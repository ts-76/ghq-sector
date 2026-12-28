import { execFile, spawnSync } from "node:child_process";
import {
  mkdir,
  readFile,
  readdir,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";
import { mapRepositories } from "../src/catalog/map-repositories.js";
import { grepRepositories } from "../src/catalog/grep.js";
import { matches, rank, selectRepository } from "../src/catalog/query.js";
import {
  indexPath,
  loadCatalog,
  refreshCatalog,
} from "../src/catalog/store.js";
import { parseConfig } from "../src/config/validate-config.js";
import { getRepoSourcePath } from "../src/shared/repo-paths.js";
import { syncWorkspace } from "../src/workspace/sync-workspace.js";
import { createConfig, makeTempRoot } from "./helpers.js";

async function fixture() {
  const root = await makeTempRoot();
  const config = createConfig(root);
  config.repos[0].tags = ["OSS", "sample"];
  const dir = getRepoSourcePath(config.ghqRoot, config.repos[0]);
  const second = getRepoSourcePath(config.ghqRoot, config.repos[1]);
  const file = indexPath(config.workspaceRoot);
  await mkdir(dir, { recursive: true });
  const put = async (name: string, body: string) => {
    const target = path.join(dir, name);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, body);
  };
  return { root, config, dir, second, file, put };
}

it("accepts the pnpm workspace root while still rejecting parent paths", async () => {
  const { config, put } = await fixture();
  await put("package.json", '{"dependencies":{"yaml":"2"}}');
  await put("packages/web/package.json", '{"dependencies":{"hono":"4"}}');
  await put("pnpm-workspace.yaml", "packages: ['.', 'packages/*']");
  const [repo] = (await refreshCatalog(config)).catalog.repositories;
  expect(repo.warnings).not.toContain("unsupported workspace pattern");
  expect(repo.dependencies).toEqual(["hono", "yaml"]);

  await put("pnpm-workspace.yaml", "packages: ['.', '../outside']");
  const [updated] = (await refreshCatalog(config)).catalog.repositories;
  expect(updated.warnings).toContain("unsupported workspace pattern");
});

it("indexes declared workspace metadata and names without copying file bodies or secrets", async () => {
  const { config, file, put } = await fixture();
  await put(
    "package.json",
    JSON.stringify({
      description: "Agent utilities",
      workspaces: ["apps/*"],
      scripts: { build: "print PRIVATE" },
      dependencies: { yaml: "https://user:PRIVATE@example.org" },
    }),
  );
  await put(
    "apps/web/package.json",
    JSON.stringify({
      dependencies: { hono: "4" },
      devDependencies: { typescript: "5" },
    }),
  );
  await put("apps/web/wrangler.jsonc", "PRIVATE");
  await put(
    "unrelated/package.json",
    JSON.stringify({ dependencies: { other: "1" } }),
  );
  await put("README.md", "# Catalog\nPRIVATE");
  for (const name of [
    "AGENTS.md",
    ".env",
    ".github/workflows/check.yml",
    ".agents/skills/build/SKILL.md",
    "bun.lock",
  ])
    await put(name, "PRIVATE");
  await syncWorkspace(config);
  const raw = await readFile(file, "utf8");
  expect(raw).not.toContain("PRIVATE");
  expect(raw).not.toContain(config.ghqRoot);
  const [one, two] = (await loadCatalog(config)).repositories;
  expect(one).toMatchObject({
    path: "projects/life",
    description: "Agent utilities",
    status: "linked",
    tags: ["OSS", "sample"],
    scripts: ["build"],
    dependencies: ["hono", "yaml"],
    devDependencies: ["typescript"],
    packageManagers: ["bun"],
    workflows: ["check.yml"],
    skills: [".agents/skills/build/SKILL.md"],
    instructions: ["AGENTS.md"],
  });
  expect(one.technologies).toContainEqual({
    name: "cloudflare-workers",
    source: "apps/web/wrangler.jsonc",
  });
  expect(two.status).toBe("missing-source");
  expect(
    matches(one, {
      tag: "oss",
      category: "projects",
      dependency: "HONO",
      technology: "cloudflare-workers",
      language: "typescript",
      has: "agents-md",
    }),
  ).toBe(true);
  expect(matches(one, { tag: "oss", category: "tools" })).toBe(false);
  expect(rank(one, "catalog").reasons).toContain("README");
  expect(rank(one, "life").score).toBeGreaterThan(rank(one, "yaml").score);
});

it("refreshes only changed entries and drops removed repositories", async () => {
  const { config, second, put, file } = await fixture();
  await mkdir(second, { recursive: true });
  await put("package.json", '{"workspaces":["apps/*"]}');
  await put("apps/web/package.json", '{"dependencies":{"hono":"1"}}');
  const first = await refreshCatalog(config);
  expect(first.updated).toBe(2);
  const raw = await readFile(file, "utf8");
  expect((await refreshCatalog(config)).unchanged).toBe(2);
  expect(await readFile(file, "utf8")).toBe(raw);
  await put("apps/web/package.json", '{"dependencies":{"react":"2"}}');
  expect((await loadCatalog(config)).repositories[0].dependencies).toEqual([
    "hono",
  ]);
  const next = await refreshCatalog(config);
  expect(next.updated).toBe(1);
  expect(next.catalog.repositories[0].dependencies).toEqual(["react"]);
  expect(next.catalog.repositories[1]).toEqual(first.catalog.repositories[1]);
  expect((await refreshCatalog(config, true)).updated).toBe(2);
  config.repos.pop();
  config.repos[0].tags = ["new"];
  expect((await loadCatalog(config)).repositories[0].tags).toEqual(["new"]);
  await refreshCatalog(config);
  expect(JSON.parse(await readFile(file, "utf8")).repositories).toHaveLength(1);
});

it("indexes Go, Rust and Python dependency names and reports malformed manifests", async () => {
  const { config, put } = await fixture();
  await put("package.json", "{");
  await put(
    "Cargo.toml",
    '[dependencies]\nserde = "1"\n[dev-dependencies]\nproptest = "1"',
  );
  await put(
    "go.mod",
    "module example\nrequire (\n example.com/lib v1.2.3\n)\n",
  );
  await put(
    "pyproject.toml",
    '[project]\ndependencies = ["httpx>=1", "my_pkg @ https://user:PRIVATE@host"]',
  );
  const [entry] = (await loadCatalog(config)).repositories;
  expect(entry.dependencies).toEqual([
    "example.com/lib",
    "httpx",
    "my_pkg",
    "serde",
  ]);
  expect(entry.devDependencies).toEqual(["proptest"]);
  expect(entry.warnings).toContain("Invalid package.json");
  expect(entry.status).toBe("missing-link");
  expect(JSON.stringify(entry)).not.toContain("PRIVATE");
});

it("rejects ambiguous names, supports IDs and validates tags", async () => {
  const { config } = await fixture();
  config.repos[1] = { ...config.repos[1], name: "life", owner: "other" };
  const { repositories } = await loadCatalog(config);
  expect(() => selectRepository(repositories, "life")).toThrow("Ambiguous");
  expect(selectRepository(repositories, "github.com/other/life").path).toBe(
    "tools/life",
  );
  expect(selectRepository(repositories, "projects/life").tags).toContain("OSS");
  expect(() => selectRepository(repositories, "absent")).toThrow("Unknown");
  expect(() =>
    parseConfig({ ...config, repos: [{ ...config.repos[0], tags: [" "] }] }),
  ).toThrow();
});

it("never follows linked metadata, source directories or unexpected workspace targets", async () => {
  const { root, config, dir, second, file, put } = await fixture();
  const outside = path.join(root, "outside");
  await mkdir(outside);
  await writeFile(
    path.join(outside, "package.json"),
    '{"description":"PRIVATE"}',
  );
  await symlink(
    path.join(outside, "package.json"),
    path.join(dir, "package.json"),
  );
  await put("pnpm-workspace.yaml", "packages: ['apps/*', '../outside']");
  await mkdir(path.join(dir, "apps"));
  await symlink(outside, path.join(dir, "apps", "linked"));
  await mkdir(path.join(config.workspaceRoot, "projects"), { recursive: true });
  await symlink(outside, path.join(config.workspaceRoot, "projects", "life"));
  const result = await refreshCatalog(config);
  expect(result.catalog.repositories[0].status).toBe("unexpected-link");
  expect(JSON.stringify(result)).not.toContain("PRIVATE");
  await symlink(outside, second);
  await expect(refreshCatalog(config)).rejects.toThrow("repository directory");
  await unlink(second);
  await unlink(file);
  await symlink(path.join(outside, "package.json"), file);
  await expect(refreshCatalog(config, true)).rejects.toThrow("metadata");
  await expect(syncWorkspace(config)).rejects.toThrow("metadata");
  expect(await readFile(path.join(outside, "package.json"), "utf8")).toContain(
    "PRIVATE",
  );
});

it("refuses concurrent writes and rebuilds an invalid index only on explicit request", async () => {
  const { config, file } = await fixture();
  await refreshCatalog(config);
  await writeFile(file, "{");
  await expect(loadCatalog(config)).rejects.toThrow("--rebuild");
  await expect(refreshCatalog(config)).rejects.toThrow("--rebuild");
  await refreshCatalog(config, true);
  await mkdir(path.join(config.workspaceRoot, ".ghq-sector-sync.lock"));
  await expect(refreshCatalog(config, true)).rejects.toThrow("lease");
  expect((await loadCatalog(config)).repositories).toHaveLength(2);
});

it("runs the CLI with a portable config, no hook execution and pure JSON stdout", async () => {
  const { config, root, put, file } = await fixture();
  config.hooks = { afterSync: ["exit 1"] };
  config.repos[1].description = "references life";
  await put("package.json", '{"dependencies":{"hono":"4"}}');
  const cfg = path.join(root, "test.json");
  await writeFile(cfg, JSON.stringify(config));
  const run = async (...args: string[]) =>
    JSON.parse(
      (
        await promisify(execFile)(
          process.execPath,
          [
            "--import",
            import.meta.resolve("tsx"),
            path.resolve("src/cli/main.ts"),
            ...args,
            "--config",
            cfg,
            "--json",
          ],
          { cwd: root, env: { ...process.env, PATH: root } },
        )
      ).stdout,
    );
  expect(await run("list", "--tag", "oss")).toHaveLength(1);
  expect(await readdir(root)).not.toContain("workspace");
  expect((await run("index")).updated).toBe(2);
  expect(
    (await run("search", "life")).map((r: { name: string }) => r.name),
  ).toEqual(["life", "dotfiles"]);
  expect((await run("context", "projects/life")).dependencies).toEqual([
    "hono",
  ]);
  await put("package.json", '{"dependencies":{"vue":"3"}}');
  expect(await run("list", "--refresh", "--dependency", "hono")).toEqual([]);
  expect(await readFile(file, "utf8")).toContain("vue");
  await expect(run("grep", "value")).rejects.toThrow("ripgrep");
});

it.skipIf(spawnSync("rg", ["--version"]).status !== 0)(
  "greps live files in selected sources only with a literal pattern",
  async () => {
    const { config, second, put, dir } = await fixture();
    await mkdir(second, { recursive: true });
    await writeFile(path.join(second, "outside"), "a.b");
    await symlink(second, path.join(dir, "alias"));
    await put(".env", "a.b");
    await put("private.key", "a.b");
    await put("node_modules/other/file", "a.b");
    await put("src/a.ts", "acb\na.b");
    const selected = { ...config, repos: config.repos.slice(0, 1) };
    expect((await grepRepositories(selected, "a.b")).hits).toEqual([
      { repository: "projects/life", file: "src/a.ts", line: 2, text: "a.b" },
    ]);
    expect((await grepRepositories(selected, "no-result")).hits).toEqual([]);
  },
);

it.skipIf(spawnSync("rg", ["--version"]).status !== 0)(
  "preserves config order across batches of matching, missing and empty repositories",
  async () => {
    const { config } = await fixture();
    const names = ["z", "none", "a", "missing", "b", "absent", "c"];
    config.repos = names.map((name) => ({ ...config.repos[0], name }));
    for (const repo of config.repos) {
      if (["missing", "absent"].includes(repo.name)) continue;
      const root = getRepoSourcePath(config.ghqRoot, repo);
      await mkdir(root, { recursive: true });
      await writeFile(
        path.join(root, "file"),
        repo.name === "none" ? "unrelated" : "target",
      );
    }
    const { hits, missing } = await grepRepositories(config, "target");
    expect(hits.map((h) => h.repository)).toEqual([
      "projects/z",
      "projects/a",
      "projects/b",
      "projects/c",
    ]);
    expect(missing).toEqual(["projects/missing", "projects/absent"]);
    const { catalog } = await refreshCatalog(config);
    expect(catalog.repositories.map((r) => r.name)).toEqual(names);
    expect((await refreshCatalog(config)).unchanged).toBe(names.length);
  },
);

it("rejects aliases in pnpm workspaces", async () => {
  const { config, put } = await fixture();
  await put("pnpm-workspace.yaml", "patterns: &p ['apps/*']\npackages: *p\n");
  expect((await loadCatalog(config)).repositories[0].warnings).toContain(
    "Invalid pnpm-workspace.yaml",
  );
});

it("limits concurrent inspections and drains the current batch before rejecting", async () => {
  const { repos } = createConfig(await makeTempRoot());
  const started: string[] = [];
  const finished: string[] = [];
  const work = mapRepositories(
    Array.from({ length: 6 }, (_, i) => ({ ...repos[0], name: String(i) })),
    async (repo) => {
      started.push(repo.name);
      if (repo.name === "1") throw new Error("inspection failed");
      await new Promise<void>((resolve) => setImmediate(resolve));
      finished.push(repo.name);
      return repo.name;
    },
  );
  expect(started).toEqual(["0", "1", "2", "3"]);
  await expect(work).rejects.toThrow("inspection failed");
  expect(finished).toEqual(["0", "2", "3"]);
  expect(started).toHaveLength(4);
});
