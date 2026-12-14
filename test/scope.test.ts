import { execFile, spawnSync } from "node:child_process";
import {
  mkdir,
  writeFile,
  readFile,
  symlink,
  rename,
  unlink,
} from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";
import { buildJsonSchema } from "../src/config/build-json-schema.js";
import { parseConfig } from "../src/config/validate-config.js";
import { serializeConfig } from "../src/config/serialize-config.js";
import { loadConfig } from "../src/config/load-config.js";
import { getRepoSourcePath } from "../src/shared/repo-paths.js";
import { generateAgentsMd } from "../src/workspace/generate-agents-md.js";
import { createConfig, makeTempRoot } from "./helpers.js";

async function setup() {
  const root = await makeTempRoot();
  const config = createConfig(root);
  config.repos[0].usage = "work";
  config.repos[0].tags = ["api"];
  config.repos[1].usage = "reference";
  config.repos[1].description = "life example";
  const file = path.join(root, "config.json");
  const save = () => writeFile(file, JSON.stringify(config));
  await save();
  const [first, second] = config.repos.map((r) =>
    getRepoSourcePath(config.ghqRoot, r),
  );
  for (const dir of [first, second]) await mkdir(dir, { recursive: true });
  await writeFile(
    path.join(first, "package.json"),
    '{"dependencies":{"hono":"4"}}',
  );
  // Hide the developer's ghq installation so the test cannot query real clones.
  const rg = spawnSync("sh", ["-c", "command -v rg"], { encoding: "utf8" });
  if (rg.status === 0) await symlink(rg.stdout.trim(), path.join(root, "rg"));
  const run = (...args: string[]) =>
    promisify(execFile)(
      process.execPath,
      [
        "--import",
        import.meta.resolve("tsx"),
        path.resolve("src/cli/main.ts"),
        ...args,
        "--config",
        file,
      ],
      { cwd: root, env: { ...process.env, PATH: root } },
    );
  return { config, root, run, save, first, second };
}

it("round trips guidance through both formats and rejects unknown values", async () => {
  const { config, root } = await setup();
  expect(
    buildJsonSchema().properties?.repos.items?.properties?.usage.enum,
  ).toEqual(["work", "reference"]);
  for (const ext of ["yaml", "json"]) {
    const file = path.join(root, "test." + ext);
    await writeFile(file, serializeConfig(file, config));
    expect((await loadConfig(file)).config.repos).toEqual(config.repos);
  }
  expect(() =>
    parseConfig({ ...config, repos: [{ ...config.repos[0], usage: "read" }] }),
  ).toThrow();
  const agents = await readFile(await generateAgentsMd(config), "utf8");
  expect(agents).toContain("Do not edit reference");
  expect(agents).not.toContain("dotfiles");
});

it("combines scope and catalog filters and respects changes after indexing", async () => {
  const { config, run, save } = await setup();
  const json = async (...args: string[]) =>
    JSON.parse((await run(...args, "--json")).stdout);
  await run("index");
  expect((await run("context", "--usage", "reference")).stdout).toContain(
    "Usage: reference",
  );
  expect(
    (
      await json(
        "context",
        "--usage",
        "work",
        "--tag",
        "API",
        "--dependency",
        "hono",
      )
    ).repos,
  ).toMatchObject([{ usage: "work", path: "projects/life" }]);
  expect(
    (await json("context", "--usage", "reference", "--category", "projects"))
      .repos,
  ).toEqual([]);
  expect((await json("context", "life")).usage).toBe("work");
  config.repos[0].usage = "reference";
  delete config.repos[1].usage;
  await save();
  expect(await json("list", "--usage", "work")).toEqual([]);
  expect(await json("search", "life", "--usage", "reference")).toMatchObject([
    { name: "life", usage: "reference" },
  ]);
  await expect(run("context", "life", "--usage", "work")).rejects.toThrow(
    "Unknown repository",
  );
  await expect(run("context", "--usage", "other")).rejects.toThrow("--usage");
}, 15000);

it("limits ranked search after sorting and keeps notices off JSON stdout", async () => {
  const { run, config, save } = await setup();
  config.repos.reverse();
  await save();
  const result = await run("search", "life", "--limit", "1", "--json");
  expect(JSON.parse(result.stdout)).toMatchObject([{ name: "life" }]);
  expect(result.stderr).toContain("truncated");
  expect((await run("search", "life", "--limit", "2")).stderr).toBe("");
  for (const invalid of ["0", "1.5", "abc"])
    await expect(run("search", "life", "--limit", invalid)).rejects.toThrow(
      "--limit",
    );
}, 10000);

it.skipIf(spawnSync("rg", ["--version"]).status !== 0)(
  "bounds live matches across repositories and stops before the output buffer fills",
  async () => {
    const { first, second, run } = await setup();
    await writeFile(path.join(first, "foo.txt"), "needle\n");
    await writeFile(path.join(second, "bar.txt"), "needle\n");
    const limited = async (limit: string, ...args: string[]) =>
      JSON.parse(
        (await run("grep", "needle", "--limit", limit, "--json", ...args))
          .stdout,
      );
    expect(await limited("1")).toMatchObject({
      truncated: true,
      hits: [{ repository: "projects/life" }],
    });
    expect(await limited("2")).toMatchObject({ truncated: false });
    expect(await limited("1", "--usage", "reference")).toMatchObject({
      truncated: false,
      hits: [{ repository: "tools/dotfiles" }],
    });
    await writeFile(path.join(first, "foo.txt"), "needle\n".repeat(100000));
    const result = await run("grep", "needle", "--limit", "2");
    expect(result.stdout.trim().split("\n")).toHaveLength(2);
    expect(result.stderr).toContain("truncated");
  },
  15000,
);

it("keeps authoritative topics and reference reasons in live context and outside generated instructions", async () => {
  const { config, save, run } = await setup();
  await run("index");
  config.repos[1].sourceOfTruthFor = "API v2";
  config.repos[1].referenceReason = "Contract\n```";
  await save();
  const text = (await run("context")).stdout;
  expect(text).toContain("Source of truth for: API v2");
  expect(text).toContain("Reference reason: Contract &#96;");
  expect(
    JSON.parse((await run("context", "dotfiles", "--json")).stdout),
  ).toMatchObject({
    sourceOfTruthFor: "API v2",
    referenceReason: "Contract\n```",
  });
  expect(await readFile(await generateAgentsMd(config), "utf8")).not.toContain(
    "API v2",
  );
});

it("checks live workspace availability even when the index is stale", async () => {
  const { config, run, first, second } = await setup();
  const link = path.join(config.workspaceRoot, "projects/life");
  await mkdir(path.dirname(link), { recursive: true });
  await symlink(first, link);
  await run("index");
  const index = path.join(config.workspaceRoot, ".ghq-sector/index.json");
  const previous = await readFile(index, "utf8");
  const check = async (status: string, available: boolean) => {
    const detail = JSON.parse((await run("context", "life", "--json")).stdout);
    const map = JSON.parse(
      (await run("context", "--usage", "work", "--json")).stdout,
    );
    expect(detail).toMatchObject({ status, available });
    expect(map.repos).toMatchObject([{ status, available }]);
  };
  await check("linked", true);
  await unlink(link);
  await check("missing-link", false);
  await symlink(second, link);
  await check("unexpected-link", false);
  await rename(first, first + "-moved");
  await check("missing-source", false);
  expect((await run("context")).stdout).toContain(
    "missing-source, unavailable",
  );
  expect(await readFile(index, "utf8")).toBe(previous);
}, 20000);

it("ranks authoritative matches, combines queries and limits only after filtering", async () => {
  const { config, save, run } = await setup();
  config.repos[1].sourceOfTruthFor = "Hono";
  config.repos[1].referenceReason = "APIの参照用";
  await save();
  const query = async (...args: string[]) =>
    JSON.parse((await run("context", "--json", ...args)).stdout);
  const result = await run(
    "context",
    "--query",
    "hono",
    "--limit",
    "1",
    "--json",
  );
  expect(JSON.parse(result.stdout)).toMatchObject({
    truncated: true,
    repos: [{ path: "tools/dotfiles", sourceOfTruthFor: "Hono" }],
  });
  expect(result.stderr).toContain("truncated");
  expect(
    (await query("--query", "hono", "--usage", "work", "--limit", "1")).repos,
  ).toMatchObject([{ path: "projects/life" }]);
  expect(
    (await query("--query", "参照用", "--query", "Hono")).repos,
  ).toMatchObject([{ path: "tools/dotfiles" }, { path: "projects/life" }]);
  expect((await query("--query", "not-present")).repos).toEqual([]);
  expect((await query("--limit", "1")).repos).toHaveLength(1);
  await expect(query("--query", " ")).rejects.toThrow("non-empty");
  await expect(query("life", "--query", "hono")).rejects.toThrow(
    "without a repository",
  );
  await expect(query("--limit", "0")).rejects.toThrow("positive integer");
  expect(
    JSON.parse((await run("search", "Hono", "--json")).stdout)[0].reasons,
  ).toContain("source of truth");
  await expect(
    readFile(path.join(config.workspaceRoot, ".ghq-sector/index.json")),
  ).rejects.toMatchObject({ code: "ENOENT" });
}, 20000);
