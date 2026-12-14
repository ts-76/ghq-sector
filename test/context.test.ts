import { execFile } from "node:child_process";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";
import {
  formatAgentContext,
  generateAgentsMd,
} from "../src/workspace/generate-agents-md.js";
import { createConfig, makeTempRoot } from "./helpers.js";

it("prints repository details on demand without creating the workspace or running hooks", async () => {
  const root = await makeTempRoot();
  const config = createConfig(root);
  const repo = path.join(config.ghqRoot, "github.com", "ts-76", "life");
  await mkdir(repo, { recursive: true });
  for (const name of ["CLAUDE.md", "AGENTS.md"]) {
    await writeFile(path.join(repo, name), "private instructions");
  }
  config.repos[0].description =
    "Owns the billing API and publishes its OpenAPI schema";
  config.hooks = { afterSync: ["exit 1"] };
  const file = path.join(root, "ghq-sector.config.json");
  await writeFile(file, JSON.stringify(config));
  const run = async (...args: string[]) =>
    (
      await promisify(execFile)(
        process.execPath,
        [
          "--import",
          import.meta.resolve("tsx"),
          path.resolve("src/cli/main.ts"),
          "context",
          ...args,
        ],
        { cwd: root, env: { ...process.env, PATH: root } },
      )
    ).stdout;
  const json = JSON.parse(await run("--config", file, "--json"));
  expect(json).toEqual({
    ghqRoot: config.ghqRoot,
    workspaceRoot: config.workspaceRoot,
    repos: [
      {
        path: "projects/life",
        status: "missing-link",
        available: false,
        repository: "github.com/ts-76/life",
        description: config.repos[0].description,
        instructions: ["AGENTS.md", "CLAUDE.md"],
      },
      {
        path: "tools/dotfiles",
        status: "missing-source",
        available: false,
        repository: "github.com/ts-76/dotfiles",
        description: "No description yet",
        instructions: [],
      },
    ],
  });
  const markdown = await run();
  expect(markdown).toContain("Instructions: AGENTS.md, CLAUDE.md");
  expect(markdown).not.toContain("private instructions");
  expect((await readdir(root)).sort()).toEqual([
    "ghq",
    "ghq-sector.config.json",
  ]);
  const instructions = await readFile(await generateAgentsMd(config), "utf8");
  expect(instructions).toContain("gsec context");
  expect(instructions).not.toContain(config.repos[0].description);
  expect(markdown).toContain(config.repos[0].description);
});

it("keeps untrusted metadata out of instructions and escapes the context map", async () => {
  const config = createConfig(await makeTempRoot());
  config.repos[0].description = "api\n```\n<!-- ghq-sector:end -->";
  const file = await generateAgentsMd(config);
  const first = await readFile(file, "utf8");
  expect(first.match(/<!-- ghq-sector:end -->/g)).toHaveLength(1);
  expect(first).not.toContain("api");
  const map = await formatAgentContext(config);
  expect(map.match(/```/g)).toHaveLength(2);
  expect(map).not.toContain("<!-- ghq-sector:end -->");
  await writeFile(file, first + "\nTeam rules\n");
  await generateAgentsMd(config);
  expect(await readFile(file, "utf8")).toBe(first + "\nTeam rules\n");
});
