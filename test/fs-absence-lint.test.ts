import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const oxlint = path.resolve("node_modules/.bin/oxlint");
const config = path.resolve(".oxlintrc.json");

async function lint(source: string) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "fs-absence-"));
  const file = path.join(dir, "sample.ts");
  await writeFile(file, source);
  try {
    return spawnSync(process.execPath, [oxlint, "-c", config, file], {
      encoding: "utf8",
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe("filesystem absence lint", () => {
  it("flags the bare readFile catch that overwrote AGENTS.md before 409dc0a", async () => {
    const result = await lint(`
      import { readFile, writeFile } from "node:fs/promises";
      export async function generate(agentsMdPath: string, section: string) {
        try {
          return await readFile(agentsMdPath, "utf8");
        } catch {
          await writeFile(agentsMdPath, section, "utf8");
          return agentsMdPath;
        }
      }
    `);

    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain("isNodeErrorCode");
    expect(result.stdout).toContain("src/shared/node-error.ts");
  });

  it("accepts a catch that ignores only ENOENT and rethrows other errors", async () => {
    const result = await lint(`
      import { readFile } from "node:fs/promises";
      import { isNodeErrorCode } from "./node-error.ts";
      export async function readOptional(filePath: string) {
        try {
          return await readFile(filePath, "utf8");
        } catch (error) {
          if (!isNodeErrorCode(error, "ENOENT")) throw error;
          return null;
        }
      }
    `);

    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain("isNodeErrorCode");
    expect(result.stdout).not.toContain("fs-absence/enoent-only");
  });
});
