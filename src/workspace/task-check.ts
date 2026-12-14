import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { open, readlink } from "node:fs/promises";
import path from "node:path";
import type { GhqWsConfig } from "../config/schema.js";
import { selectRepository } from "../catalog/query.js";
import { assertSafePath, statIfPresent } from "./safe-links.js";
import { git } from "./task-git.js";

function filenames(raw: string) {
  return raw.split("\0").filter(Boolean);
}

// Porcelain v2 includes index object IDs, but not the contents of dirty files.
export async function sourceFingerprint(dir: string) {
  const digest = createHash("sha256");
  const state = await git(
    dir,
    "status",
    "--porcelain=v2",
    "--branch",
    "--no-renames",
    "--untracked-files=all",
    "--ignore-submodules=none",
    "-z",
  );
  // Remote tracking counts can change on fetch without a local edit.
  digest.update(
    state
      .split("\0")
      .filter(
        (s) =>
          !s.startsWith("# branch.ab ") && !s.startsWith("# branch.upstream "),
      )
      .join("\0"),
  );
  const changed = await git(
    dir,
    "ls-files",
    "--modified",
    "--others",
    "--exclude-standard",
    "-z",
  );
  for (const name of new Set(filenames(changed))) {
    const file = path.join(dir, name);
    await assertSafePath(dir, file);
    const stat = await statIfPresent(file);
    if (!stat || stat.isDirectory()) continue;
    digest.update(JSON.stringify([name, stat.mode]));
    if (stat.isSymbolicLink())
      digest.update(await readlink(file, { encoding: "buffer" }));
    else if (stat.isFile()) {
      const handle = await open(
        file,
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
      );
      try {
        const content = createHash("sha256");
        for await (const chunk of handle.createReadStream({ autoClose: false }))
          content.update(chunk);
        digest.update(content.digest());
      } finally {
        await handle.close();
      }
    } else throw new Error("Unsupported file in source: " + name);
  }
  return digest.digest("hex");
}

interface Entry {
  path: string;
  sourcePath: string;
  destinationPath: string;
  usage?: string;
}
interface Baseline {
  heads: string[];
  sourceStates?: string[];
  selection?: unknown;
}
export async function checkTaskState(
  config: GhqWsConfig,
  entries: Entry[],
  record: Baseline,
  expect?: string[],
) {
  const candidates = config.repos.map((r, i) => ({
    path: entries[i].path,
    name: r.name,
    id: [r.provider, r.owner, r.name].join("/"),
    usage: r.usage,
  }));
  const required = new Set<string>();
  if (expect) {
    for (const key of expect) {
      const repo = selectRepository(candidates, key);
      if (repo.usage !== "work")
        throw new Error("Expected repository is not a worktree: " + key);
      if (required.has(repo.path))
        throw new Error("Duplicate expected repository: " + key);
      required.add(repo.path);
    }
  } else if (record.selection) {
    for (const e of entries) if (e.usage === "work") required.add(e.path);
  }
  const issues: string[] = [];
  const repos = [];
  const topics = new Map<string, string>();
  for (const [i, e] of entries.entries()) {
    const topic = config.repos[i].sourceOfTruthFor?.trim().toLowerCase();
    if (topic) {
      if (topics.has(topic))
        issues.push(
          "Conflicting sources of truth for " +
            topic +
            ": " +
            topics.get(topic) +
            ", " +
            e.path,
        );
      topics.set(topic, e.path);
    }
    const baseline = record.sourceStates?.[i];
    const sourceChanged =
      baseline === undefined
        ? null
        : baseline !== (await sourceFingerprint(e.sourcePath));
    if (sourceChanged === null)
      issues.push("Missing creation snapshot: " + e.path);
    if (sourceChanged)
      issues.push(
        (e.usage === "reference" ? "Reference" : "Original checkout") +
          " changed: " +
          e.path,
      );
    const files = new Set<string>();
    if (e.usage === "work") {
      const head = record.heads?.[i];
      if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(head))
        throw new Error("Invalid creation HEAD: " + e.path);
      const dir = e.destinationPath;
      // The working file can match the baseline while the index contains a different version.
      const changedSinceCreation = (...flags: string[]) =>
        git(
          dir,
          "diff",
          ...flags,
          "--name-only",
          "--no-ext-diff",
          "--no-textconv",
          "--no-renames",
          "-z",
          head,
          "--",
        );
      const diff = await changedSinceCreation();
      const staged = await changedSinceCreation("--cached");
      const extra = await git(
        dir,
        "ls-files",
        "--others",
        "--exclude-standard",
        "-z",
      );
      for (const file of filenames(diff + staged + extra)) files.add(file);
      if (await git(dir, "ls-files", "--unmerged", "-z"))
        issues.push("Unresolved conflicts: " + e.path);
      if (expect && files.size && !required.has(e.path))
        issues.push("Unexpected changes: " + e.path);
      if (!files.size && required.has(e.path))
        issues.push("Missing expected changes: " + e.path);
    }
    repos.push({
      path: e.path,
      usage: e.usage,
      sourceChanged,
      expected: required.has(e.path),
      files: [...files],
    });
  }
  return { task: config.taskName, ok: issues.length === 0, issues, repos };
}
