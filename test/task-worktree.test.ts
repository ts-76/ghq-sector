import { execFileSync, execFile, spawnSync } from "node:child_process";
import {
  mkdir,
  realpath,
  readFile,
  symlink,
  writeFile,
  unlink,
  rename,
} from "node:fs/promises";
import { promisify } from "node:util";
import path from "node:path";
import { expect, it } from "vitest";
import { createConfig, makeTempRoot } from "./helpers.js";
import {
  checkTask,
  createTask,
  removeTask,
  listTasks,
  taskStatus,
  loadTask,
} from "../src/workspace/tasks.js";
import { getRepoSourcePath } from "../src/shared/repo-paths.js";
import { loadCatalog } from "../src/catalog/store.js";
import { grepRepositories } from "../src/catalog/grep.js";

async function fixture() {
  const root = await makeTempRoot();
  const config = createConfig(root);
  config.repos = [
    { name: "shop", usage: "work" as const },
    { name: "ui", usage: "work" as const },
    { name: "archive", usage: "reference" as const },
    { name: "unknown", usage: undefined },
  ].map((r) => ({
    ...r,
    provider: "example.org",
    owner: "demo",
    category: "projects",
  }));
  const env = {
    PATH: process.env.PATH,
    HOME: root,
    GIT_CONFIG_NOSYSTEM: "1",
    LC_ALL: "C",
  };
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", args, {
      cwd,
      env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  const file = path.join(root, "ghq-sector.config.json");
  await writeFile(file, JSON.stringify(config));
  const sources = config.repos.map((repo) =>
    getRepoSourcePath(config.ghqRoot, repo),
  );
  for (const cwd of sources) {
    await mkdir(cwd, { recursive: true });
    git(cwd, "init", "-q");
    await writeFile(path.join(cwd, "source"), "committed");
    git(cwd, "add", "source");
    git(
      cwd,
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.org",
      "commit",
      "-qm",
      "initial",
    );
  }
  const bin = path.join(root, "bin");
  await mkdir(bin);
  for (const tool of ["git", "rg"]) {
    const result = spawnSync("sh", ["-c", "command -v " + tool], {
      encoding: "utf8",
    });
    if (result.status === 0)
      await symlink(result.stdout.trim(), path.join(bin, tool));
  }
  const at = async (cwd: string, ...args: string[]) =>
    JSON.parse(
      (
        await promisify(execFile)(
          process.execPath,
          [
            "--import",
            import.meta.resolve("tsx"),
            path.resolve("src/cli/main.ts"),
            ...args,
            "--json",
          ],
          { cwd, env: { ...env, PATH: bin } },
        )
      ).stdout,
    );
  return {
    config,
    file,
    git,
    sources,
    at,
    cli: (...args: string[]) => at(root, ...args),
    root,
  };
}

it("creates isolated worktrees from HEAD, links references and routes catalog commands", async () => {
  const {
    config,
    git,
    sources: [shop, , archive],
    cli,
  } = await fixture();
  await writeFile(path.join(shop, "source"), "unfinished");
  const one = await cli("task", "create", "one");
  const two = await cli("task", "create", "two");
  expect(await cli("task", "list")).toEqual([
    { name: "one", ready: true },
    { name: "two", ready: true },
  ]);
  expect(
    await readFile(path.join(one.workspaceRoot, "AGENTS.md"), "utf8"),
  ).toContain("Run `gsec context` here");
  const first = path.join(one.workspaceRoot, "projects/shop");
  const second = path.join(two.workspaceRoot, "projects/shop");
  expect(await realpath(path.join(one.workspaceRoot, "projects/archive"))).toBe(
    archive,
  );
  await expect(
    realpath(path.join(one.workspaceRoot, "projects/unknown")),
  ).rejects.toMatchObject({ code: "ENOENT" });
  await writeFile(path.join(first, "source"), "uniqueTaskText");
  await writeFile(path.join(first, "AGENTS.md"), "local");
  await writeFile(
    path.join(first, "package.json"),
    JSON.stringify({
      description: "TaskSpecific",
      dependencies: { hono: "4" },
    }),
  );
  expect(await readFile(path.join(second, "source"), "utf8")).toBe("committed");
  expect(await readFile(path.join(shop, "source"), "utf8")).toBe("unfinished");
  expect((await cli("task", "status", "one")).repos).toMatchObject([
    { dirty: true, branch: "task/one" },
    { dirty: false, branch: "task/one" },
    { usage: "reference", dirty: false },
  ]);
  expect(
    (await cli("context", "--task", "one", "--usage", "work")).repos,
  ).toMatchObject([
    {
      status: "worktree",
      available: true,
      description: "TaskSpecific",
      instructions: ["AGENTS.md"],
    },
    { path: "projects/ui" },
  ]);
  expect(
    (await cli("context", "--task", "one", "--query", "TaskSpecific")).repos,
  ).toMatchObject([
    { path: "projects/shop", status: "worktree", available: true },
  ]);
  expect(
    (await cli("context", "--task", "one", "--query", "archive")).repos,
  ).toMatchObject([
    {
      path: "projects/archive",
      usage: "reference",
      status: "linked",
      available: true,
    },
  ]);
  expect(await cli("index", "--task", "one")).toMatchObject({
    total: 3,
    missing: [],
    warnings: [],
  });
  expect(await cli("context", "shop", "--task", "one")).toMatchObject({
    status: "worktree",
    head: git(first, "rev-parse", "HEAD"),
  });
  expect(await cli("search", "TaskSpecific", "--task", "one")).toHaveLength(1);
  expect(await cli("list", "--task", "two", "--dependency", "hono")).toEqual(
    [],
  );
  expect(await cli("list", "--dependency", "hono")).toEqual([]);
  if (spawnSync("rg", ["--version"]).status === 0) {
    expect(
      (await cli("grep", "uniqueTaskText", "--task", "one")).hits,
    ).toHaveLength(1);
    expect((await cli("grep", "uniqueTaskText", "--task", "two")).hits).toEqual(
      [],
    );
    expect((await grepRepositories(config, "uniqueTaskText")).hits).toEqual([]);
  }
  expect(() => git(shop, "worktree", "remove", first)).toThrow();
  expect((await loadCatalog(config)).repositories).toHaveLength(4);
}, 30000);

it("rejects unsafe names, missing work, duplicate tasks and collisions before changing any checkout", async () => {
  const {
    config,
    file,
    sources: [shop, ui],
    git,
  } = await fixture();
  for (const name of ["../bad", "-x", "a/b", ""])
    await expect(createTask(config, name, file)).rejects.toThrow(
      "Invalid task",
    );
  await expect(
    createTask({ ...config, repos: config.repos.slice(2) }, "empty", file),
  ).rejects.toThrow("usage: work");
  git(ui, "branch", "task/taken");
  await expect(createTask(config, "taken", file)).rejects.toThrow(
    "Branch already exists",
  );
  expect(git(shop, "branch", "--list", "task/taken")).toBe("");
  expect(await listTasks(config)).toEqual([]);
  await createTask(config, "one", file);
  await expect(createTask(config, "one", file)).rejects.toThrow(
    "already exists",
  );
  config.repos[0].usage = "reference";
  await expect(loadTask(config, "one")).rejects.toThrow("scope differs");
}, 15000);

it("rejects substituted links, detached worktrees and redirected metadata", async () => {
  const { config, file, root, git } = await fixture();
  const { workspaceRoot } = await createTask(config, "test", file);
  const ref = path.join(workspaceRoot, "projects/archive");
  await unlink(ref);
  await symlink(root, ref);
  await expect(loadTask(config, "test")).rejects.toThrow(
    "Unexpected reference",
  );
  await expect(removeTask(config, "test", true)).rejects.toThrow(
    "Unexpected reference",
  );
  git(path.join(workspaceRoot, "projects/shop"), "checkout", "--detach");
  await expect(removeTask(config, "test", true)).rejects.toThrow(
    "Wrong worktree",
  );
  await expect(taskStatus(config, "test")).rejects.toThrow("Wrong worktree");
  const parent = path.dirname(workspaceRoot);
  await rename(parent, parent + "-old");
  await symlink(parent + "-old", parent);
  await expect(createTask(config, "next", file)).rejects.toThrow("symlink");
  await expect(loadTask(config, "test")).rejects.toThrow("symlink");
}, 15000);

it("keeps a partial task inspectable when a later Git operation fails", async () => {
  const {
    config,
    file,
    sources: [shop, ui],
    git,
  } = await fixture();
  // A concurrent Git writer holds a lock on the second repository.
  const refs = path.join(ui, ".git", "refs", "heads", "task");
  await mkdir(refs, { recursive: true });
  await writeFile(path.join(refs, "blocked.lock"), "held");
  await expect(createTask(config, "blocked", file)).rejects.toThrow(
    "Incomplete task",
  );
  expect(await listTasks(config)).toEqual([{ name: "blocked", ready: false }]);
  const dir = path.join(
    config.workspaceRoot,
    ".ghq-sector",
    "tasks",
    "blocked",
  );
  expect(
    JSON.parse(await readFile(path.join(dir, "task.json"), "utf8")).completed,
  ).toEqual(["projects/shop"]);
  expect(git(shop, "worktree", "list")).toContain("task/blocked");
  await expect(loadTask(config, "blocked")).rejects.toThrow("Incomplete task");
  expect(await readFile(path.join(refs, "blocked.lock"), "utf8")).toBe("held");
}, 15000);

it("previews by default, then removes only task worktrees and links, retaining branches and notes", async () => {
  const {
    cli,
    git,
    sources: [shop, ui, archive],
  } = await fixture();
  const { workspaceRoot } = await cli("task", "create", "done");
  await cli("index", "--task", "done");
  const note = "keep this";
  for (const dir of [archive, shop, workspaceRoot])
    await writeFile(path.join(dir, "notes"), note);
  const preview = await cli("task", "remove", "done");
  expect(preview).toMatchObject({
    removed: false,
    worktrees: ["projects/shop", "projects/ui"],
    links: ["projects/archive"],
    archive: null,
  });
  expect(git(shop, "worktree", "list")).toContain("task/done");
  const result = await cli("task", "remove", "done", "--yes");
  expect(result.removed).toBe(true);
  expect(await cli("task", "list")).toEqual([]);
  for (const dir of [archive, shop, result.archive])
    expect(await readFile(path.join(dir, "notes"), "utf8")).toBe(note);
  for (const dir of [shop, ui]) {
    expect(git(dir, "worktree", "list")).not.toContain("task/done");
    expect(git(dir, "branch", "--list", "task/done")).toContain("task/done");
  }
  await expect(
    realpath(path.join(result.archive, "projects/archive")),
  ).rejects.toThrow();
}, 30000);

it("preflights every repo including ignored files, hidden edits, locks and unmerged commits", async () => {
  const {
    config,
    file,
    git,
    sources: [shop, ui],
  } = await fixture();
  const { workspaceRoot } = await createTask(config, "safe", file);
  const dir = path.join(workspaceRoot, "projects/ui");
  const remove = () => removeTask(config, "safe", true);
  const extra = path.join(dir, "private");
  await writeFile(extra, "keep");
  await expect(remove()).rejects.toThrow("untracked");
  await writeFile(path.join(ui, ".git/info/exclude"), "private\n");
  await expect(remove()).rejects.toThrow("ignored");
  expect(await readFile(extra, "utf8")).toBe("keep");
  await unlink(extra);
  git(ui, "worktree", "lock", dir);
  await expect(remove()).rejects.toThrow("Locked");
  git(ui, "worktree", "unlock", dir);
  const merge = path.join(
    git(dir, "rev-parse", "--absolute-git-dir"),
    "MERGE_HEAD",
  );
  await writeFile(merge, git(dir, "rev-parse", "HEAD") + "\n");
  await expect(remove()).rejects.toThrow("Git operation in progress");
  await unlink(merge);
  await writeFile(path.join(dir, "source"), "edited");
  await expect(remove()).rejects.toThrow("Modified");
  git(dir, "update-index", "--assume-unchanged", "source");
  await expect(remove()).rejects.toThrow("index flags");
  git(dir, "update-index", "--no-assume-unchanged", "source");
  git(dir, "add", "source");
  await expect(remove()).rejects.toThrow("Modified");
  git(
    dir,
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.org",
    "commit",
    "-qm",
    "new",
  );
  await expect(remove()).rejects.toThrow("Unmerged");
  expect(git(shop, "worktree", "list")).toContain("task/safe");
  expect(await listTasks(config)).toEqual([{ name: "safe", ready: true }]);
  git(ui, "merge", "--ff-only", "task/safe");
  expect((await remove()).removed).toBe(true);
  expect(await readFile(path.join(ui, "source"), "utf8")).toBe("edited");
}, 30000);

it("persists a subset for all operations and infers the task inside nested work directories", async () => {
  const {
    at,
    cli,
    git,
    sources: [shop, ui],
    file,
  } = await fixture();
  const { workspaceRoot } = await cli(
    "task",
    "create",
    "subset",
    "--work",
    "projects/shop",
    "--reference",
    "archive,example.org/demo/unknown",
  );
  const nested = path.join(workspaceRoot, "projects/shop/lib");
  await mkdir(nested);
  await writeFile(path.join(nested, "ghq-sector.config.json"), "{}");
  const context = await at(nested, "context");
  expect(context.task).toBe("subset");
  expect(context.repos.map((r: { path: string }) => r.path)).toEqual([
    "projects/shop",
    "projects/archive",
    "projects/unknown",
  ]);
  expect(await cli("context", "--task", "subset")).toEqual(context);
  expect(await at(workspaceRoot, "task", "status")).toMatchObject({
    name: "subset",
  });
  expect(await at(nested, "index")).toMatchObject({ total: 3 });
  expect(await at(nested, "list")).toHaveLength(3);
  expect(await at(nested, "search", "shop")).toHaveLength(1);
  if (spawnSync("rg", ["--version"]).status === 0)
    expect(
      (await at(nested, "grep", "committed", "--usage", "work")).hits,
    ).toHaveLength(1);
  await expect(at(nested, "context", "--task", "other")).rejects.toThrow(
    "Conflicting task",
  );
  expect(git(ui, "branch", "--list", "task/subset")).toBe("");
  await unlink(path.join(nested, "ghq-sector.config.json"));
  expect((await cli("task", "remove", "subset")).worktrees).toEqual([
    "projects/shop",
  ]);
  const manifest = path.join(workspaceRoot, "task.json");
  const data = JSON.parse(await readFile(manifest, "utf8"));
  delete data.configPath;
  await writeFile(manifest, JSON.stringify(data));
  await expect(at(nested, "context")).rejects.toThrow("no config path");
  expect(await at(nested, "context", "--config", file)).toEqual(context);
  await writeFile(
    manifest,
    JSON.stringify({ ...data, selection: { work: ["ui"], reference: [] } }),
  );
  await expect(cli("task", "remove", "subset", "--yes")).rejects.toThrow(
    "scope differs",
  );
  expect(git(shop, "worktree", "list")).toContain("task/subset");
  await writeFile(manifest, JSON.stringify(data));
  expect((await cli("task", "remove", "subset", "--yes")).removed).toBe(true);
}, 30000);

it("fails closed before creating a branch on invalid or ambiguous selections", async () => {
  const {
    config,
    cli,
    file,
    git,
    sources: [shop],
  } = await fixture();
  for (const args of [
    ["--reference", "archive"],
    ["--work", "shop,"],
    ["--work", "archive"],
    ["--work", "shop,missing"],
    ["--work", "shop", "--reference", "projects/shop"],
  ]) {
    await expect(cli("task", "create", "bad", ...args)).rejects.toThrow();
  }
  await expect(cli("task", "list", "--work", "shop")).rejects.toThrow(
    "only for task create",
  );
  config.repos.push({ ...config.repos[0], category: "tools", owner: "other" });
  await expect(
    createTask(config, "bad", file, { work: ["shop"], reference: [] }),
  ).rejects.toThrow("Ambiguous");
  expect(git(shop, "branch", "--list", "task/bad")).toBe("");
  expect(await listTasks(config)).toEqual([]);
}, 15000);

it("checks explicit targets against creation HEAD and detects subsequent changes even in dirty originals", async () => {
  const {
    config,
    cli,
    at,
    git,
    sources: [shop, , archive],
  } = await fixture();
  const notes = path.join(archive, "notes");
  await writeFile(notes, "draft");
  await writeFile(path.join(shop, "source"), "wip");
  const { workspaceRoot } = await cli(
    "task",
    "create",
    "verify",
    "--work",
    "shop,ui",
    "--reference",
    "archive",
  );
  const dir = path.join(workspaceRoot, "projects/shop");
  await expect(at(workspaceRoot, "task", "check")).rejects.toMatchObject({
    code: 1,
    stdout: expect.stringContaining("Missing expected changes: projects/ui"),
  });
  await writeFile(path.join(dir, "source"), "new");
  git(dir, "add", "source");
  git(
    dir,
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.org",
    "commit",
    "-qm",
    "test",
  );
  expect(
    await cli("task", "check", "verify", "--expect", "shop"),
  ).toMatchObject({ ok: true });
  const uiDir = path.join(workspaceRoot, "projects/ui");
  const staged = path.join(uiDir, "source");
  const original = await readFile(staged);
  await writeFile(staged, "staged only");
  git(uiDir, "add", "source");
  await writeFile(staged, original);
  expect((await checkTask(config, "verify", ["shop"])).issues).toEqual([
    "Unexpected changes: projects/ui",
  ]);
  git(uiDir, "restore", "--staged", "source");
  await writeFile(path.join(workspaceRoot, "projects/ui/new file"), "added");
  expect(await at(workspaceRoot, "task", "check")).toMatchObject({
    ok: true,
    repos: [
      { files: ["source"] },
      { files: ["new file"] },
      { sourceChanged: false },
    ],
  });
  expect((await checkTask(config, "verify", ["shop"])).issues).toEqual([
    "Unexpected changes: projects/ui",
  ]);
  await writeFile(notes, "other");
  await writeFile(path.join(shop, "source"), "new wip");
  const result = await checkTask(config, "verify");
  expect(result.issues).toEqual([
    "Original checkout changed: projects/shop",
    "Reference changed: projects/archive",
  ]);
  await expect(
    at(workspaceRoot, "task", "check", "--expect", "archive"),
  ).rejects.toThrow("not a worktree");
  expect(await readFile(notes, "utf8")).toBe("other");
}, 30000);

it("does not pass missing snapshots or conflicting source declarations", async () => {
  const { config, file } = await fixture();
  const { workspaceRoot } = await createTask(config, "legacy", file);
  expect((await checkTask(config, "legacy")).ok).toBe(true);
  config.repos[0].sourceOfTruthFor = "Receipts";
  config.repos[2].sourceOfTruthFor = "receipts";
  expect((await checkTask(config, "legacy")).issues[0]).toContain(
    "Conflicting sources",
  );
  const manifest = path.join(workspaceRoot, "task.json");
  const state = JSON.parse(await readFile(manifest, "utf8"));
  delete state.sourceStates;
  await writeFile(manifest, JSON.stringify(state));
  expect((await checkTask(config, "legacy")).issues).toContain(
    "Missing creation snapshot: projects/archive",
  );
  expect((await taskStatus(config, "legacy")).repos).toHaveLength(3);
}, 15000);

it("keeps creation order and source snapshots when config changes order or gains a repo", async () => {
  const {
    config,
    file,
    cli,
    sources: [shop, , archive],
  } = await fixture();
  const { workspaceRoot } = await cli("task", "create", "stable");
  await writeFile(path.join(archive, "new"), "external");
  config.repos.reverse();
  config.repos.unshift({ ...config.repos[0], name: "later", usage: "work" });
  await writeFile(file, JSON.stringify(config));
  expect(
    (await cli("context", "--task", "stable")).repos.map(
      (r: { path: string }) => r.path,
    ),
  ).toEqual(["projects/shop", "projects/ui", "projects/archive"]);
  expect((await checkTask(config, "stable")).issues).toEqual([
    "Reference changed: projects/archive",
  ]);
  await unlink(path.join(archive, "new"));
  expect((await cli("task", "check", "stable")).ok).toBe(true);
  expect(await cli("task", "list", "--stale")).toEqual([]);
  const preview = await cli("task", "prune", "--dry-run", "--days", "0");
  expect(preview).toMatchObject({
    dryRun: true,
    tasks: [{ name: "stable", removable: true, merged: true }],
  });
  expect(await realpath(path.join(workspaceRoot, "projects/shop"))).not.toBe(
    shop,
  );
  await writeFile(path.join(workspaceRoot, "projects/shop/active"), "keep");
  expect(await cli("task", "list", "--stale", "--days", "0")).toMatchObject([
    { name: "stable", removable: false },
  ]);
  await expect(cli("task", "prune", "--yes")).rejects.toThrow();
  await unlink(path.join(workspaceRoot, "projects/shop/active"));
  const removed = await cli("task", "remove", "stable", "--yes");
  const after = await cli("task", "prune", "--dry-run", "--days", "0");
  expect(after.archives[0].path).toBe(path.dirname(removed.archive));
}, 30000);
