import { spawnSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { makeTempRoot } from "./helpers.js";

const oxlint = path.resolve("node_modules/.bin/oxlint");
const config = path.resolve(".oxlintrc.json");
const helper = JSON.stringify(path.resolve("src/shared/node-error.js"));

async function lint(source: string, expected: "accept" | "reject") {
  const dir = await makeTempRoot();
  const file = path.join(dir, "sample.ts");
  await writeFile(file, source);
  const result = spawnSync(
    process.execPath,
    [oxlint, "-c", config, "--format", "json", file],
    { encoding: "utf8" },
  );

  expect(result.error).toBeUndefined();
  expect(result.status, result.stderr || result.stdout).toBe(
    expected === "accept" ? 0 : 1,
  );
  const { diagnostics } = JSON.parse(result.stdout) as {
    diagnostics: { code: string }[];
  };
  expect(diagnostics.map(({ code }) => code)).toEqual(
    expected === "accept" ? [] : ["fs-absence(enoent-only)"],
  );
}

describe("filesystem absence lint", () => {
  it("flags the bare readFile catch that overwrote AGENTS.md before 409dc0a", async () => {
    await lint(
      `
      import { readFile, writeFile } from "node:fs/promises";
      export async function generate(agentsMdPath: string, section: string) {
        try {
          return await readFile(agentsMdPath, "utf8");
        } catch {
          await writeFile(agentsMdPath, section, "utf8");
          return agentsMdPath;
        }
      }
    `,
      "reject",
    );
  });

  it.each([
    [
      "an ENOENT early return",
      'if (isNodeErrorCode(error, "ENOENT")) return null; throw error;',
    ],
    [
      "an ENOENT guard",
      'if (!isNodeErrorCode(error, "ENOENT")) throw error; return null;',
    ],
    [
      "a direct code guard",
      'if (error.code !== "ENOENT") throw error; return null;',
    ],
    [
      "a rethrow with cause",
      'throw new Error("Cannot read file", { cause: error });',
    ],
  ])("accepts %s", async (_case, body) => {
    await lint(
      `
      import { readFile } from "node:fs/promises";
      ${body.includes("isNodeErrorCode") ? `import { isNodeErrorCode } from ${helper};` : ""}
      export async function readOptional(filePath: string) {
        try {
          return await readFile(filePath, "utf8");
        } catch (error) {
          ${body}
        }
      }
    `,
      "accept",
    );
  });

  it.each([
    [
      "EACCES",
      'if (isNodeErrorCode(error, "EACCES")) return null; throw error;',
    ],
    [
      "an unused ENOENT check",
      'isNodeErrorCode(error, "ENOENT"); return null;',
    ],
    [
      "an unguarded fallback",
      'if (isNodeErrorCode(error, "ENOENT")) return null; return null;',
    ],
    [
      "another error code alongside ENOENT",
      'if (isNodeErrorCode(error, "ENOENT") || isNodeErrorCode(error, "EACCES")) return null; throw error;',
    ],
    [
      "an earlier non-ENOENT fallback",
      'if (isNodeErrorCode(error, "EACCES")) return null; if (!isNodeErrorCode(error, "ENOENT")) throw error; return null;',
    ],
    [
      "an ENOENT check on a different error",
      'if (isNodeErrorCode(new Error(), "ENOENT")) return null; throw error;',
    ],
  ])("rejects %s", async (_case, body) => {
    await lint(
      `
      import { readFile } from "node:fs/promises";
      import { isNodeErrorCode } from ${helper};
      export async function readOptional(filePath: string) {
        try {
          return await readFile(filePath, "utf8");
        } catch (error) {
          ${body}
        }
      }
    `,
      "reject",
    );
  });

  it("accepts a catch around an unrelated method or a shadowed import", async () => {
    await lint(
      `
      import { readFile } from "node:fs/promises";
      export { readFile };
      export async function lookup(cache: { readFile(key: string): string }, readFile: (key: string) => string) {
        try {
          return cache.readFile("key") ?? readFile("key");
        } catch {
          return null;
        }
      }
    `,
      "accept",
    );
  });

  it.each([
    [
      "a namespace import",
      'import * as fs from "node:fs/promises";',
      "fs.stat",
    ],
    [
      "an aliased import",
      'import { access as probe } from "node:fs/promises";',
      "probe",
    ],
    [
      "a promises export",
      'import { promises as fs } from "node:fs";',
      "fs.access",
    ],
    ["a synchronous probe", 'import fs from "node:fs";', "fs.statSync"],
  ])("rejects a broad fallback around %s", async (_case, statement, call) => {
    await lint(
      `
      ${statement}
      export async function exists(filePath: string) {
        try {
          await ${call}(filePath);
          return true;
        } catch {
          return false;
        }
      }
    `,
      "reject",
    );
  });
});
