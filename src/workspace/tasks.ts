import { git } from "./task-git.js";
import { sourceFingerprint, checkTaskState } from "./task-check.js";
import {
  mkdir,
  mkdtemp,
  unlink,
  readdir,
  readFile,
  realpath,
  rename,
  symlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";

import { hash } from "../catalog/metadata.js";
import { checkedSource } from "../catalog/availability.js";
import type { GhqWsConfig } from "../config/schema.js";
import {
  getRepoDestinationPath,
  getRepoSourcePath,
} from "../shared/repo-paths.js";
import { generateAgentsMd } from "./generate-agents-md.js";
import {
  assertDirectory,
  assertDistinctLinks,
  assertMetadataFile,
  assertSafePath,
  statIfPresent,
  withWorkspaceSyncLease,
} from "./safe-links.js";

import { selectTaskRepos, type TaskSelection } from "./task-selection.js";

const tasksRoot = (base: GhqWsConfig) =>
  path.resolve(base.workspaceRoot, ".ghq-sector", "tasks");
const validName = (name: string) =>
  typeof name === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(name);
const branchFor = (name: string) => "task/" + name;

function taskPaths(base: GhqWsConfig, name: string) {
  if (!validName(name))
    throw new Error(
      "Invalid task name. Use 1-64 letters, digits, hyphens or underscores, starting with a letter or digit.",
    );
  const workspaceRoot = path.join(tasksRoot(base), name);
  return { workspaceRoot, file: path.join(workspaceRoot, "task.json") };
}
function scope(
  base: GhqWsConfig,
  name: string,
  selection?: TaskSelection,
  order?: string[],
) {
  const { workspaceRoot } = taskPaths(base, name);
  const selected = selectTaskRepos(base, selection);
  // Creation order also indexes heads and sourceStates in existing task files.
  const byPath = new Map<string, (typeof selected)[number] | null>();
  for (const repo of selected) {
    const key = repo.category + "/" + repo.name;
    byPath.set(key, byPath.has(key) ? null : repo);
  }
  const repos = order
    ? order.map((key) => {
        const repo = byPath.get(key);
        if (!repo)
          throw new Error(
            "Task scope differs from current config: " +
              key +
              ". Restore the original entry before continuing.",
          );
        return repo;
      })
    : selected;
  if (order && selection && order.length !== selected.length)
    throw new Error("Task scope differs from current config: " + name);
  const entries = repos.map((repo) => {
    for (const part of [repo.provider, repo.owner, repo.category, repo.name]) {
      if (
        !part ||
        part === "." ||
        part === ".." ||
        /[\\/]/.test(part) ||
        [...part].some((c) => c.charCodeAt(0) < 32)
      )
        throw new Error("Unsafe task repository path: " + part);
    }
    if (
      [
        ".ghq-sector",
        ".git",
        "agents.md",
        "task.json",
        "task.tmp",
        ".ghq-sector-sync.lock",
      ].includes(repo.category.toLowerCase())
    )
      throw new Error("Reserved task category: " + repo.category);
    return {
      path: repo.category + "/" + repo.name,
      usage: repo.usage,
      sourcePath: path.resolve(getRepoSourcePath(base.ghqRoot, repo)),
      destinationPath: getRepoDestinationPath(workspaceRoot, repo),
    };
  });
  assertDistinctLinks(entries, true);
  const scopeHash = hash([name, entries]);
  const config = { ...base, repos, taskName: name, workspaceRoot };
  return {
    config,
    entries,
    scopeHash,
    workspaceRoot,
    file: path.join(workspaceRoot, "task.json"),
  };
}

async function worktrees(source: string) {
  return (await git(source, "worktree", "list", "--porcelain", "-z"))
    .split("\0\0")
    .map((block) => block.split("\0"));
}

export async function verifyCheckout(dir: string) {
  const marker = await statIfPresent(path.join(dir, ".git"));
  if (
    !marker ||
    marker.isSymbolicLink() ||
    (await git(dir, "rev-parse", "--show-toplevel")) !== (await realpath(dir))
  )
    throw new Error("Expected Git checkout: " + dir);
}

export async function createTask(
  base: GhqWsConfig,
  name: string,
  configPath: string,
  selection?: TaskSelection,
) {
  const { config, entries, scopeHash, workspaceRoot, file } = scope(
    base,
    name,
    selection,
  );
  if (!entries.some((e) => e.usage === "work"))
    throw new Error("Task requires at least one repository with usage: work");
  return withWorkspaceSyncLease(base.workspaceRoot, async () => {
    await assertDirectory(base.workspaceRoot, workspaceRoot);
    if (await statIfPresent(workspaceRoot))
      throw new Error("Task already exists: " + workspaceRoot);
    const branch = branchFor(name);
    const commonDirs = new Set<string>();
    const canonicalRoot = path.join(
      await realpath(base.workspaceRoot),
      ".ghq-sector",
      "tasks",
      name,
    );
    const heads: string[] = [];
    const sourceStates: string[] = [];
    // Complete every preflight before creating any branch.
    for (const [i, entry] of entries.entries()) {
      const source = await checkedSource(base, config.repos[i]);
      if (!source) throw new Error("Missing source: " + entry.path);
      const relative = path.relative(await realpath(source), canonicalRoot);
      if (
        !relative ||
        (!relative.startsWith(".." + path.sep) &&
          relative !== ".." &&
          !path.isAbsolute(relative))
      )
        throw new Error("Task path inside source checkout: " + entry.path);
      await verifyCheckout(source);
      const common = await realpath(
        await git(
          source,
          "rev-parse",
          "--path-format=absolute",
          "--git-common-dir",
        ),
      );
      if (commonDirs.has(common))
        throw new Error("Duplicate task repository: " + entry.path);
      commonDirs.add(common);
      heads.push(await git(source, "rev-parse", "--verify", "HEAD^{commit}"));
      sourceStates.push(await sourceFingerprint(source));
      if (entry.usage === "work") {
        const target = path.join(canonicalRoot, entry.path);
        if (
          (await worktrees(source)).some(
            (fields) => fields[0] === "worktree " + target,
          )
        )
          throw new Error("Worktree already registered: " + target);
      }
      if (
        entry.usage === "work" &&
        (
          await git(
            source,
            "for-each-ref",
            "--format=%(refname)",
            "refs/heads/task",
          )
        )
          .split("\n")
          .some(
            (ref) =>
              ref === "refs/heads/task" ||
              ref === "refs/heads/" + branch ||
              ref.startsWith("refs/heads/" + branch + "/"),
          )
      )
        throw new Error(
          "Branch already exists: " + branch + " in " + entry.path,
        );
    }
    await mkdir(tasksRoot(base), { recursive: true, mode: 0o700 });
    await mkdir(workspaceRoot, { mode: 0o700 });
    const completed: string[] = [];
    async function record(ready: boolean) {
      const temp = path.join(workspaceRoot, "task.tmp");
      await writeFile(
        temp,
        JSON.stringify({
          name,
          scopeHash,
          branch,
          heads,
          sourceStates,
          completed,
          ready,
          selection,
          configPath: path.resolve(configPath),
          configCwd: process.cwd(),
        }) + "\n",
        { flag: "wx", mode: 0o600 },
      );
      await rename(temp, file);
    }
    try {
      await record(false);
      for (const [i, entry] of entries.entries()) {
        await assertSafePath(workspaceRoot, entry.destinationPath);
        await mkdir(path.dirname(entry.destinationPath), { recursive: true });
        if (await statIfPresent(entry.destinationPath))
          throw new Error("Occupied path: " + entry.destinationPath);
        if (entry.usage === "work")
          await git(
            entry.sourcePath,
            "worktree",
            "add",
            "-b",
            branch,
            entry.destinationPath,
            heads[i],
          );
        else await symlink(entry.sourcePath, entry.destinationPath, "dir");
        completed.push(entry.path);
        await record(false);
      }
      await generateAgentsMd(config, configPath);
      await record(true);
    } catch (error) {
      throw new Error(
        "Incomplete task at " +
          workspaceRoot +
          ". Inspect task.json and git worktree list. No automatic removal. " +
          String(error),
        { cause: error },
      );
    }
    return { name, branch, workspaceRoot, completed };
  });
}

export async function listTasks(base: GhqWsConfig) {
  const root = tasksRoot(base);
  await assertDirectory(base.workspaceRoot, root);
  if (!(await statIfPresent(root))) return [];
  const tasks = [];
  for (const item of await readdir(root, { withFileTypes: true })) {
    if (!item.isDirectory() || !validName(item.name)) continue;
    const file = path.join(root, item.name, "task.json");
    await assertMetadataFile(base.workspaceRoot, file);
    const state = (await statIfPresent(file))
      ? JSON.parse(await readFile(file, "utf8"))
      : null;
    tasks.push({
      name: item.name,
      ready: state?.name === item.name && state?.ready === true,
    });
  }
  return tasks.sort((a, b) => a.name.localeCompare(b.name));
}

async function inspectTask(
  base: GhqWsConfig,
  name: string,
  includeStatus: boolean,
  removing = false,
) {
  const { file, workspaceRoot } = taskPaths(base, name);
  await assertMetadataFile(base.workspaceRoot, file);
  if (!(await statIfPresent(file))) throw new Error("Unknown task: " + name);
  const record = JSON.parse(await readFile(file, "utf8"));
  if (record?.ready === true && !Array.isArray(record.completed))
    throw new Error("Invalid task manifest: " + file);
  const { config, entries, scopeHash } = scope(
    base,
    name,
    record?.selection,
    record?.ready === true ? record.completed : undefined,
  );
  if (record?.name !== name || record.scopeHash !== scopeHash)
    throw new Error(
      "Task scope differs from current config: " +
        name +
        ". Restore original paths and roles or pass --config with the original configuration.",
    );
  if (record.ready !== true)
    throw new Error(
      "Incomplete task. Inspect " + file + " and git worktree list.",
    );
  const branch = branchFor(name);
  const repos = [];
  for (const [i, e] of entries.entries()) {
    await assertSafePath(workspaceRoot, e.destinationPath);
    const checkout = await checkedSource(base, config.repos[i]);
    if (!checkout) throw new Error("Missing source: " + e.path);
    await verifyCheckout(checkout);
    const stat = await statIfPresent(e.destinationPath);
    if (e.usage === "reference") {
      if (
        !stat?.isSymbolicLink() ||
        (await realpath(e.destinationPath)) !== (await realpath(checkout))
      )
        throw new Error("Unexpected reference link: " + e.path);
    } else {
      if (!stat?.isDirectory())
        throw new Error("Missing or replaced worktree: " + e.path);
      await verifyCheckout(e.destinationPath);
      const target = await realpath(e.destinationPath);
      const registered = (await worktrees(checkout)).find((fields) => {
        return (
          fields[0] === "worktree " + target &&
          fields.includes("branch refs/heads/" + branch)
        );
      });
      if (!registered)
        throw new Error(
          "Wrong worktree or branch for " +
            e.path +
            " (expected " +
            branch +
            ")",
        );
      if (removing) {
        if (registered.some((f) => f === "locked" || f.startsWith("locked ")))
          throw new Error("Locked worktree: " + e.path);
        await checkRemoval(e, branch);
      }
    }
    if (includeStatus) {
      const cwd = e.usage === "work" ? e.destinationPath : checkout;
      repos.push({
        path: e.path,
        usage: e.usage,
        branch: (await git(cwd, "branch", "--show-current")) || null,
        head: await git(cwd, "rev-parse", "HEAD"),
        dirty: !!(await git(
          cwd,
          "status",
          "--porcelain",
          "--untracked-files=normal",
        )),
      });
    }
  }
  return {
    config,
    record,
    entries,
    status: { name, branch, workspaceRoot, repos },
  };
}

export async function loadTask(base: GhqWsConfig, name: string) {
  return (await inspectTask(base, name, false)).config;
}
export async function taskStatus(base: GhqWsConfig, name: string) {
  return (await inspectTask(base, name, true)).status;
}

export async function checkTask(
  base: GhqWsConfig,
  name: string,
  expect?: string[],
) {
  const { config, record, entries } = await inspectTask(base, name, false);
  return checkTaskState(config, entries, record, expect);
}

type TaskEntry = ReturnType<typeof scope>["entries"][number];

async function checkRemoval(entry: TaskEntry, branch: string) {
  const { destinationPath: dir, sourcePath: source } = entry;
  const common = await realpath(
    await git(
      source,
      "rev-parse",
      "--path-format=absolute",
      "--git-common-dir",
    ),
  );
  const admin = await realpath(
    await git(dir, "rev-parse", "--absolute-git-dir"),
  );
  if (
    path.dirname(admin) !== path.join(common, "worktrees") ||
    (await realpath(
      (await readFile(path.join(admin, "gitdir"), "utf8")).trimEnd(),
    )) !== path.join(await realpath(dir), ".git") ||
    (await git(dir, "branch", "--show-current")) !== branch
  )
    throw new Error("Unexpected Git metadata: " + dir);
  for (const marker of [
    "MERGE_HEAD",
    "CHERRY_PICK_HEAD",
    "REVERT_HEAD",
    "BISECT_START",
    "rebase-merge",
    "rebase-apply",
    "sequencer",
    "index.lock",
  ]) {
    if (await statIfPresent(path.join(admin, marker)))
      throw new Error(
        "Git operation in progress: " + dir + " (" + marker + ")",
      );
  }
  // Git worktree remove can discard ignored files, and status can hide index flags.
  if (
    await git(
      dir,
      "status",
      "--porcelain=v1",
      "--ignored",
      "--untracked-files=all",
      "--ignore-submodules=none",
    )
  )
    throw new Error(
      "Modified, untracked or ignored files in " +
        dir +
        ". Inspect git status --ignored.",
    );
  if (
    (await git(dir, "ls-files", "-v", "--stage", "-z"))
      .split("\0")
      .some(
        (line) =>
          line && (!line.startsWith("H ") || line.startsWith("H 160000 ")),
      )
  )
    throw new Error("Unsupported index flags or submodules in " + dir);
  const head = await git(dir, "rev-parse", "--verify", "HEAD^{commit}");
  if (await git(source, "rev-list", "--max-count=1", head, "--not", "HEAD"))
    throw new Error(
      "Unmerged commits: " +
        entry.path +
        " (" +
        branch +
        " is not contained in the source HEAD)",
    );
}

export async function removeTask(
  base: GhqWsConfig,
  name: string,
  apply = false,
) {
  const { workspaceRoot, file } = taskPaths(base, name);
  const branch = branchFor(name);
  return withWorkspaceSyncLease(base.workspaceRoot, async () => {
    await assertMetadataFile(base.workspaceRoot, file);
    if (!(await statIfPresent(file))) throw new Error("Unknown task: " + name);
    const archiveRoot = path.join(
      base.workspaceRoot,
      ".ghq-sector",
      "removed-tasks",
    );
    await assertDirectory(base.workspaceRoot, archiveRoot);
    const { archive, plan } = await withWorkspaceSyncLease(
      workspaceRoot,
      async () => {
        // Validate the whole set before touching even the first checkout.
        const { record, entries } = await inspectTask(base, name, false, true);
        const work = entries.filter((e) => e.usage === "work");
        const links = entries.filter((e) => e.usage === "reference");
        const plan = {
          name,
          workspaceRoot,
          branch,
          worktrees: work.map((e) => e.path),
          links: links.map((e) => e.path),
        };
        if (!apply) return { plan, archive: null };
        await mkdir(archiveRoot, { recursive: true, mode: 0o700 });
        const archiveDir = await mkdtemp(path.join(archiveRoot, name + "-"));
        const temp = path.join(workspaceRoot, "task.tmp");
        await writeFile(
          temp,
          JSON.stringify({ ...record, ready: false, removing: true }) + "\n",
          { flag: "wx", mode: 0o600 },
        );
        await rename(temp, file);
        try {
          for (const e of work) {
            await assertDirectory(base.workspaceRoot, e.destinationPath);
            await checkRemoval(e, branch);
            await git(
              e.sourcePath,
              "worktree",
              "remove",
              "--",
              e.destinationPath,
            );
          }
          for (const e of links) {
            await assertSafePath(base.workspaceRoot, e.destinationPath);
            if (
              !(await statIfPresent(e.destinationPath))?.isSymbolicLink() ||
              (await realpath(e.destinationPath)) !==
                (await realpath(e.sourcePath))
            )
              throw new Error("Unexpected reference link: " + e.path);
            await unlink(e.destinationPath);
          }
        } catch (error) {
          throw new Error(
            "Incomplete removal. Inspect " +
              file +
              " and git worktree list. " +
              String(error),
            { cause: error },
          );
        }
        return { plan, archive: path.join(archiveDir, name) };
      },
    );
    // Preserve notes, edited instructions and any other contents without recursive deletion.
    if (archive) await rename(workspaceRoot, archive);
    return { ...plan, removed: !!archive, archive };
  });
}

// A timestamp is only a hint. Always run the removal preflight, never delete by age.
export async function inspectOldTasks(base: GhqWsConfig, days: number) {
  if (!Number.isSafeInteger(days) || days < 0)
    throw new Error("--days must be a non-negative integer");
  const now = Date.now();
  const age = (time: number) => Math.floor((now - time) / 86400000);
  const tasks = [];
  for (const { name, ready } of await listTasks(base)) {
    const { file } = taskPaths(base, name);
    let latest = (await statIfPresent(file))?.mtimeMs ?? 0;
    if (latest && age(latest) < days) continue;
    let blocked: string | null = null;
    let merged: boolean | null = null;
    try {
      const { entries } = await inspectTask(base, name, false);
      merged = true;
      for (const e of entries) {
        if (e.usage !== "work") continue;
        const dir = e.destinationPath;
        const admin = await git(dir, "rev-parse", "--absolute-git-dir");
        const log = await statIfPresent(path.join(admin, "logs", "HEAD"));
        latest = Math.max(
          latest,
          log?.mtimeMs ?? 0,
          (await statIfPresent(dir))?.mtimeMs ?? 0,
        );
        if (age(latest) >= days) {
          const edits = await git(
            dir,
            "ls-files",
            "--modified",
            "--others",
            "--exclude-standard",
            "-z",
          );
          for (const relative of edits.split("\0").filter(Boolean)) {
            const file = path.join(dir, relative);
            await assertSafePath(dir, file);
            latest = Math.max(
              latest,
              (await statIfPresent(file))?.mtimeMs ?? 0,
            );
            if (age(latest) < days) break;
          }
        }
        if (age(latest) < days) break;
        if (
          await git(
            e.sourcePath,
            "rev-list",
            "--max-count=1",
            await git(dir, "rev-parse", "HEAD"),
            "--not",
            "HEAD",
          )
        )
          merged = false;
      }
      if (age(latest) < days) continue;
      await inspectTask(base, name, false, true);
    } catch (error) {
      blocked = error instanceof Error ? error.message : String(error);
    }
    tasks.push({
      name,
      ready,
      ageDays: latest ? age(latest) : null,
      merged,
      blocked,
      removable: !blocked,
    });
  }
  const archive = path.join(base.workspaceRoot, ".ghq-sector", "removed-tasks");
  await assertDirectory(base.workspaceRoot, archive);
  const archives = [];
  if (await statIfPresent(archive)) {
    for (const item of await readdir(archive, { withFileTypes: true })) {
      if (!item.isDirectory()) continue;
      const dir = path.join(archive, item.name);
      const stat = await statIfPresent(dir);
      if (stat && age(stat.mtimeMs) >= days)
        archives.push({ path: dir, ageDays: age(stat.mtimeMs) });
    }
  }
  return { days, tasks, archives };
}
