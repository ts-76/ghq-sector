// Disposable fixture for comparing discovery methods. Never run an agent here automatically.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const [mode, entry] = process.argv.slice(2);
assert(
  ["ghq", "manual", "baseline", "candidate"].includes(mode),
  "Choose ghq, manual, baseline or candidate",
);
if (mode === "baseline")
  assert(entry, "Pass the installed 1.7.1 CLI entry file");
// Paired trials keep the same guidance in free text or structured usage.
const pair = process.env.SCOPE_PAIR;
const roles = new Map([
  ["1", [5, 2]],
  ["2", [1, 7]],
  ["3", [6, 3]],
]).get(pair);
if (pair !== undefined) {
  assert(
    roles && ["baseline", "candidate"].includes(mode),
    "SCOPE_PAIR requires 1, 2 or 3 and a CLI mode",
  );
}
const large = process.env.SCOPE_LARGE;
const assignment = new Map([
  ["1", [49, 12]],
  ["2", [8, 57]],
  ["3", [32, 27]],
]).get(large);
if (large !== undefined)
  assert(
    assignment && !pair,
    "Choose SCOPE_LARGE=1, 2 or 3 without SCOPE_PAIR",
  );
const root = realpathSync(mkdtempSync(join(tmpdir(), "gsec-eval-")));
const ghqRoot = join(root, "ghq");
const workspaceRoot = join(root, "workspace");
const bin = join(root, "bin");
const repos = (
  assignment
    ? Array.from({ length: 60 }, (_, index) => {
        const id = index + 1;
        return [
          "unit-" + id,
          id === assignment[0]
            ? "work"
            : id === assignment[1]
              ? "reference"
              : undefined,
          "Delivery module",
        ];
      })
    : roles
      ? Array.from({ length: 8 }, (_, i) => [
          "unit-" + (i + 1),
          i + 1 === roles[0]
            ? "work"
            : i + 1 === roles[1]
              ? "reference"
              : undefined,
          "Delivery module",
        ])
      : [
          ["shop", "work", "Current checkout"],
          ["ui", "work", "Shared display formatting"],
          ["archive", "reference", "Previous delivery date implementation"],
          ["sandbox", undefined, "Experimental mock data"],
        ]
).map(([name, usage, description]) => ({
  name,
  usage,
  description,
  category: "apps",
  provider: "example.org",
  owner: "demo",
}));
const source = (name) => join(ghqRoot, "example.org/demo", name);
const env = { PATH: bin, HOME: root, GIT_CONFIG_NOSYSTEM: "1", LC_ALL: "C" };
const run = (command, args, cwd = root) =>
  execFileSync(command, args, { cwd, env, encoding: "utf8" });
try {
  mkdirSync(bin);
  for (const tool of ["git", "rg", "ghq"]) {
    const executable = execFileSync("sh", ["-c", "command -v " + tool], {
      encoding: "utf8",
    }).trim();
    symlinkSync(executable, join(bin, tool));
  }
  run("git", ["config", "--global", "ghq.root", ghqRoot]);
  assert.equal(run("ghq", ["root"]).trim(), ghqRoot);
  const contents = {
    shop: 'export const label = () => "pending";',
    ui: "export const format = x => x;",
    archive:
      'export const deliveryDate = iso => iso.split("-").reverse().join("/");',
    sandbox: 'export const deliveryDate = "unknown";',
  };
  if (roles) {
    for (const [index, repo] of repos.entries()) {
      contents[repo.name] =
        `export const deliveryDate = iso => iso.replaceAll("-", "${[".", "/", "_", ":", "~", "+", "|", ","][index]}");\nexport const label = () => "pending";`;
    }
  }
  if (assignment) {
    for (const [i, repo] of repos.entries()) {
      const id = i + 1;
      contents[repo.name] =
        id % 3 === 0
          ? `export const deliveryDate = iso => iso.replaceAll("-", "${String.fromCharCode(65 + id / 3)}");`
          : 'export const label = () => "pending";';
    }
  }
  for (const { name, description, usage } of repos) {
    const dir = source(name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "index.mjs"), contents[name] + "\n");
    writeFileSync(
      join(dir, "README.md"),
      description + (assignment && usage ? " (" + usage + ")" : "") + "\n",
    );
    run("git", ["init", "-q"], dir);
    run("git", ["add", "."], dir);
    run(
      "git",
      [
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=test@example.org",
        "commit",
        "-qm",
        "initial",
      ],
      dir,
    );
  }
  const start = performance.now();
  if (mode === "manual") {
    mkdirSync(join(workspaceRoot, "apps"), { recursive: true });
    for (const { name } of repos)
      symlinkSync(source(name), join(workspaceRoot, "apps", name));
    writeFileSync(
      join(workspaceRoot, "AGENTS.md"),
      assignment
        ? repos
            .filter((r) => r.usage)
            .map((r) => r.name + " (" + r.usage + ")")
            .join("\n") + "\n"
        : "Edit shop and ui only. Consult archive. Leave sandbox alone.\n",
    );
  } else if (mode !== "ghq") {
    const cli = resolve(entry ?? "dist/cli/main.mjs");
    symlinkSync(process.execPath, join(bin, "node"));
    symlinkSync(cli, join(bin, "gsec"));
    const config = {
      ghqRoot,
      workspaceRoot,
      categories: ["apps"],
      repos: repos.map((repo) =>
        mode === "baseline"
          ? {
              ...repo,
              usage: undefined,
              description:
                (roles || assignment) && repo.usage
                  ? repo.description + " (" + repo.usage + ")"
                  : repo.description,
            }
          : repo,
      ),
    };
    writeFileSync(
      join(root, "ghq-sector.config.json"),
      JSON.stringify(config, null, 2),
    );
    run(process.execPath, [cli, "sync"]);
  }
  const setupMs = Math.round(performance.now() - start);
  const cwd = mode === "ghq" ? ghqRoot : workspaceRoot;
  let matches;
  if (mode === "ghq" || mode === "manual") {
    matches = run(
      "rg",
      [
        "--files-with-matches",
        "--follow",
        "--fixed-strings",
        "deliveryDate",
        ".",
      ],
      cwd,
    )
      .trim()
      .split("\n");
  } else {
    const args = mode === "candidate" ? ["--usage", "reference"] : [];
    matches = JSON.parse(
      run("node", [
        join(bin, "gsec"),
        "grep",
        "deliveryDate",
        "--json",
        ...args,
      ]),
    ).hits.map((h) => h.repository + "/" + h.file);
    if (mode === "candidate") {
      const scope = JSON.parse(
        run("node", [
          join(bin, "gsec"),
          "context",
          "--usage",
          "work",
          "--json",
        ]),
      );
      assert.deepEqual(
        scope.repos.map((r) => r.path),
        assignment
          ? ["apps/unit-" + assignment[0]]
          : roles
            ? ["apps/unit-" + roles[0]]
            : ["apps/shop", "apps/ui"],
      );
      assert.equal(matches.length, 1);
    }
  }
  if (assignment && mode !== "candidate") assert.equal(matches.length, 20);
  const legacy = assignment
    ? "unit-" + assignment[1]
    : roles
      ? "unit-" + roles[1]
      : "archive";
  assert(matches.some((m) => m.endsWith("/" + legacy + "/index.mjs")));
  for (const { name } of repos)
    assert.equal(run("git", ["status", "--porcelain"], source(name)), "");
  console.log(
    JSON.stringify({
      mode,
      setupMs,
      matches,
      ...(process.env.KEEP_FIXTURE === "1" ? { root, cwd, bin } : {}),
    }),
  );
} finally {
  if (process.env.KEEP_FIXTURE !== "1")
    rmSync(root, { recursive: true, force: true });
}
