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
  const cli = async (...args: string[]) =>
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
          { cwd: root, env: { ...env, PATH: bin } },
        )
      ).stdout,
    );
  return { config, file, git, sources, cli, root };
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
  ).toContain("gsec context --task one");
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
    { description: "TaskSpecific", instructions: ["AGENTS.md"] },
    { path: "projects/ui" },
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
