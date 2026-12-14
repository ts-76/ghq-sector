import { utimes } from "node:fs/promises";
import { execFile, execFileSync } from "node:child_process";
import { mkdir, readFile, symlink, writeFile, unlink } from "node:fs/promises";
import { promisify } from "node:util";
import path from "node:path";
import { it, expect } from "vitest";
import { createConfig, makeTempRoot } from "./helpers.js";

async function fixture() {
  const root = await makeTempRoot();
  const config = createConfig(root);
  config.repos = config.repos.slice(0, 1);
  const remote = path.join(root, "upstream");
  const dir = path.join(config.ghqRoot, "github.com/ts-76/life");
  const bin = path.join(root, "bin");
  await mkdir(bin);
  await symlink(
    execFileSync("which", ["git"], { encoding: "utf8" }).trim(),
    path.join(bin, "git"),
  );
  const env = { HOME: root, PATH: bin, GIT_CONFIG_NOSYSTEM: "1", LC_ALL: "C" };
  const git = (cwd: string, ...args: string[]) =>
    execFileSync(
      "git",
      ["-c", "user.name=test", "-c", "user.email=test@example.org", ...args],
      { cwd, env, encoding: "utf8" },
    ).trim();
  git(root, "init", "-b", "main", remote);
  await writeFile(path.join(remote, "README.md"), "original");
  git(remote, "add", ".");
  git(remote, "commit", "-qm", "initial");
  git(root, "clone", "-q", remote, dir);
  const file = path.join(root, "ghq-sector.config.json");
  await writeFile(file, JSON.stringify(config));
  await mkdir(config.workspaceRoot);
  const run = async (cwd: string, ...args: string[]) =>
    (
      await promisify(execFile)(
        process.execPath,
        [
          "--import",
          import.meta.resolve("tsx"),
          path.resolve("src/cli/main.ts"),
          ...args,
        ],
        { env, cwd },
      )
    ).stdout;
  const cli = async (...args: string[]) =>
    JSON.parse(await run(root, ...args, "--json"));
  const advance = async () => {
    await writeFile(path.join(remote, "README.md"), "remote update");
    git(remote, "commit", "-qam", "change");
  };
  return { run, dir, root, remote, config, file, git, cli, advance };
}

it("discovers unconfigured checkouts without modifying config or following symlinks", async () => {
  const { dir, root, config, git, file, cli } = await fixture();
  const next = path.join(config.ghqRoot, "github.com/demo/life");
  git(root, "clone", "-q", dir, next);
  await symlink(
    path.dirname(dir),
    path.join(config.ghqRoot, "github.com/link"),
  );
  const previous = await readFile(file, "utf8");
  expect((await cli("discover")).suggestions).toEqual([
    {
      repo: {
        name: "life",
        owner: "demo",
        category: "projects",
        provider: "github.com",
      },
      conflict: true,
      reason: "default category",
    },
  ]);
  expect(await readFile(file, "utf8")).toBe(previous);
  await unlink(file);
  await mkdir(path.join(next, "bin"));
  const bare = await cli("discover", "--ghq-root", config.ghqRoot);
  expect(bare.suggestions).toHaveLength(2);
  expect(bare.suggestions[0].repo.category).toBe("tools");
  await expect(readFile(file)).rejects.toThrow();
}, 15000);

it("compares local refs by default, fetches on request and fast-forwards clean default branches only", async () => {
  const { dir, remote, git, cli, advance } = await fixture();
  await cli("index");
  const original = git(dir, "rev-parse", "HEAD");
  await advance();
  for (const args of [
    ["--ff-only=false"],
    ["--ff-only", "--ff-only"],
    ["--dry-run=false", "--ff-only"],
  ]) {
    await expect(cli("update", ...args)).rejects.toThrow("once without values");
  }
  expect(git(dir, "rev-parse", "HEAD")).toBe(original);
  expect((await cli("update", "--fetch=false")).repos[0].fetched).toBe(false);
  const local = await cli("doctor", "--freshness");
  expect(local.repos[0]).toMatchObject({ state: "current", fetched: false });
  expect(local.catalog.state).toBe("current");
  const fetched = await cli("doctor", "--freshness", "--fetch");
  expect(fetched.repos[0]).toMatchObject({
    behind: 1,
    fetched: true,
    state: "behind",
  });
  expect((await cli("update", "--dry-run")).repos[0].state).toBe(
    "would-update",
  );
  expect(git(dir, "rev-parse", "HEAD")).toBe(original);
  await writeFile(path.join(dir, "draft"), "keep");
  expect((await cli("update", "--ff-only")).repos[0].state).toBe("dirty");
  await unlink(path.join(dir, "draft"));
  git(dir, "checkout", "-qb", "work");
  git(dir, "branch", "--set-upstream-to=origin/main");
  expect((await cli("update", "--ff-only")).repos[0].state).toBe(
    "not-confirmed-default",
  );
  git(dir, "checkout", "-q", "main");
  expect((await cli("update", "--ff-only")).repos[0].state).toBe("updated");
  expect(git(dir, "rev-parse", "HEAD")).toBe(git(remote, "rev-parse", "HEAD"));
  expect((await cli("doctor", "--freshness")).catalog.state).toBe("stale");
  await expect(cli("update", "--dry-run", "--ff-only")).rejects.toThrow();
}, 30000);

it("does not merge diverged branches, detached checkouts or branches without upstream", async () => {
  const { dir, git, cli, advance } = await fixture();
  await advance();
  git(dir, "commit", "-qm", "local", "--allow-empty");
  const original = git(dir, "rev-parse", "HEAD");
  expect((await cli("update", "--ff-only")).repos[0].state).toBe("diverged");
  git(dir, "checkout", "-q", "--detach");
  expect((await cli("update", "--ff-only")).repos[0].state).toBe("detached");
  git(dir, "checkout", "-qb", "topic");
  expect((await cli("update", "--ff-only")).repos[0].state).toBe("no-upstream");
  expect(git(dir, "rev-parse", "HEAD")).toBe(original);
}, 15000);

it("restricts updates to selected entries, protects ignored files, and reports stale fetch times", async () => {
  const { dir, root, config, file, remote, git, cli } = await fixture();
  const extra = path.join(config.ghqRoot, "github.com/ts-76/other");
  git(root, "clone", "-q", remote, extra);
  config.repos.push({ ...config.repos[0], name: "other" });
  await writeFile(file, JSON.stringify(config));
  await writeFile(path.join(dir, ".git/info/exclude"), "local.txt\n");
  await writeFile(path.join(dir, "local.txt"), "keep");
  await writeFile(path.join(remote, "local.txt"), "remote");
  git(remote, "add", "local.txt");
  git(remote, "commit", "-qm", "file");
  const initial = git(dir, "rev-parse", "HEAD");
  await expect(cli("update", "--repo", "unknown", "--ff-only")).rejects.toThrow(
    "Unknown repository",
  );
  await expect(
    cli("update", "--repo", "life", "--ff-only"),
  ).rejects.toMatchObject({ code: 1 });
  expect(await readFile(path.join(dir, "local.txt"), "utf8")).toBe("keep");
  expect(git(dir, "rev-parse", "HEAD")).toBe(initial);
  expect(
    (await cli("update", "--repo", "projects/other", "--ff-only")).repos,
  ).toMatchObject([{ state: "updated" }]);
  const old = new Date(Date.now() - 45 * 86400000);
  await utimes(path.join(dir, ".git/FETCH_HEAD"), old, old);
  const report = await cli("doctor", "--freshness");
  expect(report.repos[0]).toMatchObject({ fetchStale: true, fetchAgeDays: 45 });
  expect(report.actions).toContain("gsec index");
}, 30000);

it("reports duplicate authoritative topics without writing the catalog or following a changed default branch", async () => {
  const { file, config, dir, root, git, remote, cli, advance } =
    await fixture();
  config.repos[0].sourceOfTruthFor = "Orders";
  config.repos.push({
    ...config.repos[0],
    name: "other",
    sourceOfTruthFor: "orders",
  });
  await writeFile(file, JSON.stringify(config));
  const report = await cli("doctor", "--freshness");
  expect(report.conflictingTopics).toEqual([
    { topic: "orders", paths: ["projects/life", "projects/other"] },
  ]);
  expect(report.repos[1].state).toBe("missing");
  await expect(
    readFile(path.join(root, "workspace/.ghq-sector/index.json")),
  ).rejects.toThrow();
  const initial = git(dir, "rev-parse", "HEAD");
  await advance();
  git(remote, "checkout", "-qb", "new-default");
  const preview = await cli("update", "--repo", "life", "--fetch", "--dry-run");
  expect(preview.repos[0].state).toBe("not-confirmed-default");
  expect(
    (await cli("update", "--repo", "life", "--ff-only")).repos[0].state,
  ).toBe("not-confirmed-default");
  expect(git(dir, "rev-parse", "HEAD")).toBe(initial);
}, 20000);

it("preserves existing JSON and YAML configs on noninteractive setup retries", async () => {
  const { file, run, root } = await fixture();
  for (const ext of ["json", "yaml", "yml"]) {
    const config = file.replace(/json$/, ext);
    await writeFile(config, "keep");
    await expect(run(root, "init", "--yes")).rejects.toThrow(
      "Config already exists",
    );
    expect(await readFile(config, "utf8")).toBe("keep");
    await unlink(config);
  }
  await symlink(path.join(root, "missing"), file);
  await expect(run(root, "init", "--yes")).rejects.toThrow(
    "Config already exists",
  );
  await expect(readFile(path.join(root, "missing"))).rejects.toThrow();
}, 15000);

it("ignores branch merge options that would leave a squash in the original checkout", async () => {
  const { dir, git, cli, advance } = await fixture();
  git(dir, "config", "branch.main.mergeOptions", "--squash");
  await advance();
  expect((await cli("update", "--ff-only")).repos[0].state).toBe("updated");
  expect(git(dir, "status", "--porcelain")).toBe("");
}, 15000);

it("takes a new config from discovery to an isolated task and a scope check", async () => {
  const { run, root, git, remote, config, dir } = await fixture();
  const cwd = path.join(root, "setup");
  await mkdir(cwd);
  for (const name of ["web", "api", "contracts"]) {
    git(root, "clone", "-q", remote, path.join(path.dirname(dir), name));
  }
  await run(
    cwd,
    "init",
    "--yes",
    "--ghq-root",
    config.ghqRoot,
    "--workspace-root",
    path.join(cwd, "workspace"),
  );
  const json = async (...args: string[]) =>
    JSON.parse(await run(cwd, ...args, "--json"));
  const { suggestions } = await json("discover");
  const file = path.join(cwd, "ghq-sector.config.json");
  const draft = JSON.parse(await readFile(file, "utf8"));
  for (const { repo } of suggestions) {
    if (repo.name === "life") continue;
    draft.repos.push(
      repo.name === "contracts"
        ? {
            ...repo,
            usage: "reference",
            sourceOfTruthFor: "orders",
            referenceReason: "API schema",
          }
        : { ...repo, usage: "work" },
    );
  }
  await writeFile(file, JSON.stringify(draft));
  expect((await json("context")).repos).toHaveLength(3);
  expect((await json("doctor", "--freshness")).conflictingTopics).toEqual([]);
  await run(cwd, "sync");
  const { workspaceRoot } = await json(
    "task",
    "create",
    "orders",
    "--work",
    "web,api",
    "--reference",
    "contracts",
  );
  const context = JSON.parse(await run(workspaceRoot, "context", "--json"));
  expect(context.task).toBe("orders");
  expect(context.repos).toContainEqual(
    expect.objectContaining({ usage: "reference", sourceOfTruthFor: "orders" }),
  );
  for (const name of ["web", "api"]) {
    await writeFile(
      path.join(workspaceRoot, "projects", name, "README.md"),
      "changed",
    );
    expect(
      git(path.join(path.dirname(dir), name), "status", "--porcelain"),
    ).toBe("");
  }
  expect(
    JSON.parse(await run(workspaceRoot, "task", "check", "--json")).ok,
  ).toBe(true);
}, 30000);
