import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const temp = await mkdtemp(join(tmpdir(), "ghq-sector-pack-check-"));
const env = { ...process.env };
for (const key of [
  "ACTIONS_ID_TOKEN_REQUEST_URL",
  "ACTIONS_ID_TOKEN_REQUEST_TOKEN",
  "NODE_AUTH_TOKEN",
  "NPM_TOKEN",
])
  delete env[key];
try {
  const packed = spawnSync(
    "bun",
    [
      "pm",
      "pack",
      "--ignore-scripts",
      "--filename",
      join(temp, "package-check.tgz"),
      "--quiet",
    ],
    { encoding: "utf8", env },
  );
  assert.equal(packed.status, 0, packed.stderr || packed.error?.message);
  const filename = "package-check.tgz";
  const tarball = join(temp, filename);
  const contents = spawnSync("tar", ["-xOf", tarball, "package/package.json"], {
    encoding: "utf8",
  });
  assert.equal(contents.status, 0, contents.stderr);
  const manifest = JSON.parse(contents.stdout);
  const expected = JSON.parse(await readFile("package.json", "utf8"));
  assert.equal(manifest.name, expected.name);
  assert.equal(manifest.version, expected.version);
  const listed = spawnSync("tar", ["-tzf", tarball], { encoding: "utf8" });
  assert.equal(listed.status, 0, listed.stderr);
  const files = new Set(listed.stdout.trim().split("\n"));
  for (const name of ["gsec", "ghq-sector"])
    assert.equal(manifest.bin[name], "dist/cli/main.mjs");
  for (const file of ["dist/cli/main.mjs", "dist/cli/ui.json", "LICENSE"])
    assert.ok(files.has(`package/${file}`), `Package is missing ${file}`);
  for (const file of files) {
    if (file.startsWith("package/dist/"))
      assert.match(file, /^package\/dist\/cli\/(main\.mjs|ui\.json)$/);
  }
  const extract = (archive, file) =>
    execFileSync("tar", ["-xOzf", archive, "package/" + file]);
  const ui = JSON.parse(extract(tarball, "dist/cli/ui.json"));
  assert.equal(ui.version, manifest.version);
  const archive = `dist/ghq-sector-ui-${manifest.version}.tgz`;
  const bytes = await readFile(archive);
  assert.equal(bytes.length, ui.size);
  assert.equal(
    "sha512-" + createHash("sha512").update(bytes).digest("base64"),
    ui.integrity,
  );
  const uiPackage = JSON.parse(extract(archive, "package.json"));
  assert.equal(uiPackage.name, "ghq-sector-ui");
  assert.equal(uiPackage.version, manifest.version);
  assert.ok(ui.files["index.html"]);
  assert.ok(Object.keys(ui.files).some((file) => file.endsWith(".js")));
  assert.deepEqual(
    execFileSync("tar", ["-tzf", archive], { encoding: "utf8" })
      .trim()
      .split("\n")
      .sort(),
    ["package.json", "LICENSE", ...Object.keys(ui.files)]
      .map((file) => "package/" + file)
      .sort(),
  );
  for (const [file, hash] of Object.entries(ui.files)) {
    assert.equal(
      createHash("sha256").update(extract(archive, file)).digest("hex"),
      hash,
    );
  }
  console.log(
    `CLI: ${(await readFile(tarball)).length} bytes, optional UI: ${bytes.length} bytes`,
  );
  if (process.argv.includes("--consumer")) {
    const cwd = join(temp, "consumer");
    const userconfig = join(temp, "user.npmrc");
    const globalconfig = join(temp, "global.npmrc");
    await mkdir(cwd);
    await writeFile(join(cwd, "package.json"), '{"private":true}\n');
    await writeFile(userconfig, "");
    await writeFile(globalconfig, "");
    const install = spawnSync(
      "npm",
      [
        "install",
        tarball,
        "--engine-strict",
        "--ignore-scripts",
        "--no-audit",
        "--no-fund",
        "--registry=https://registry.npmjs.org",
        `--userconfig=${userconfig}`,
        `--globalconfig=${globalconfig}`,
      ],
      { cwd, env, encoding: "utf8" },
    );
    assert.equal(install.status, 0, install.stderr || install.error?.message);
    const cli = spawnSync(
      process.execPath,
      [join(cwd, "node_modules", manifest.name, manifest.bin.gsec), "--help"],
      { cwd, env, encoding: "utf8" },
    );
    assert.equal(cli.status, 0, cli.stderr || cli.error?.message);
    assert.match(cli.stdout, /ghq-sector/);
    console.log(
      `Consumer install and CLI startup passed on ${process.version}`,
    );
  }
  console.log(
    JSON.stringify(
      {
        name: manifest.name,
        version: manifest.version,
        checkedBins: manifest.bin,
        files: files.size,
        publication: "disabled",
      },
      null,
      2,
    ),
  );
} finally {
  await rm(temp, { recursive: true, force: true });
}
