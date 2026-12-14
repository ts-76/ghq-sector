import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { listPackageFiles } from "../scripts/package-files.mjs";
import { makeTempRoot } from "./helpers.js";

it("accepts a shared CLI entry once and rejects repeated tar paths", async () => {
  const cwd = await makeTempRoot();
  const cli = "package/dist/cli/main.mjs";
  const ui = "package/dist/cli/ui.json";
  await mkdir(join(cwd, "package/dist/cli"), { recursive: true });
  await writeFile(join(cwd, cli), "console.log('gsec')");
  await writeFile(join(cwd, ui), "{}");
  const pack = (...paths) =>
    execFileSync("tar", ["-czf", "-", ...paths], { cwd });

  expect([...listPackageFiles(pack(cli, ui))]).toEqual([cli, ui]);
  expect(() => listPackageFiles(pack(cli, cli, ui))).toThrow(
    `Duplicate archive entry: ${cli}`,
  );
  expect(() => listPackageFiles(pack(ui, cli, ui))).toThrow(
    `Duplicate archive entry: ${ui}`,
  );
});
