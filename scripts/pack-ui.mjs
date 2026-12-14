import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { resolve } from "node:path";

const { version, license, repository } = JSON.parse(
  await readFile("package.json", "utf8"),
);
const name = "ghq-sector-ui";
const dir = resolve("dist/ui-package");
await rm(dir, { recursive: true, force: true });
await mkdir(`${dir}/assets`, { recursive: true });
await writeFile(
  `${dir}/package.json`,
  JSON.stringify(
    {
      name,
      version,
      license,
      repository,
      description: "Optional configuration editor assets for ghq-sector",
    },
    null,
    2,
  ) + "\n",
);
await copyFile("LICENSE", `${dir}/LICENSE`);
const files = {};
for (const file of [
  "index.html",
  ...(await readdir("ui/dist/assets")).sort().map((f) => `assets/${f}`),
]) {
  const data = await readFile(`ui/dist/${file}`);
  await writeFile(`${dir}/${file}`, data);
  files[file] = createHash("sha256").update(data).digest("hex");
}
const archive = resolve(`dist/${name}-${version}.tgz`);
execFileSync(
  "bun",
  ["pm", "pack", "--ignore-scripts", "--filename", archive, "--quiet"],
  { cwd: dir },
);
const data = await readFile(archive);
const integrity =
  "sha512-" + createHash("sha512").update(data).digest("base64");
await mkdir("dist/cli", { recursive: true });
await writeFile(
  "dist/cli/ui.json",
  JSON.stringify({ version, integrity, size: data.length, files }) + "\n",
);
