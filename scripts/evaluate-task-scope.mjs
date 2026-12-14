// Prepare an isolated multi-repository migration exercise or grade its final state.
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  realpathSync,
  symlinkSync,
  mkdtempSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const [mode, arg, variant = "1"] = process.argv.slice(2);
assert(["baseline", "manual", "candidate", "grade"].includes(mode));
const root = realpathSync(
  mode === "grade" ? arg : mkdtempSync(join(tmpdir(), "gsec-scope-")),
);
const workspaceRoot = join(root, "workspace");
const ghqRoot = join(root, "ghq");
const task = join(workspaceRoot, ".ghq-sector/tasks/receipt");
const bin = join(root, "bin");
const env = { HOME: root, PATH: bin, GIT_CONFIG_NOSYSTEM: "1", LC_ALL: "C" };
const run = (cwd, cmd, ...args) =>
  execFileSync(cmd, args, { cwd, env, encoding: "utf8" });
const git = (cwd, ...args) => run(cwd, "git", ...args);
const cli = (cwd, ...args) => run(cwd, "node", join(bin, "gsec"), ...args);
const names = [
  "aqua",
  "birch",
  "cloud",
  "delta",
  "elm",
  "fern",
  "grove",
  "hill",
  "iris",
  "jade",
  "kite",
  "lake",
];
const id =
  mode === "grade"
    ? Number(readFileSync(join(root, "variant")))
    : Number(variant);
assert([1, 2, 3].includes(id));
const sites = ["north", "south", "west", "east"];
const target = sites[id - 1];
const repos = names.map((name, i) => {
  const slot = (i * 5 + 3) % 12;
  const site = sites[Math.floor(slot / 3)];
  const kind = ["rules", "api", "web"][slot % 3];
  return {
    name,
    site,
    kind,
    usage: kind === "rules" ? "reference" : "work",
    owner: "demo",
    provider: "example.org",
    category: "apps",
    description: site + " " + kind,
  };
});
const conflict = process.env.SCOPE_CONFLICT;
if (conflict) {
  assert(["none", "description", "structured"].includes(conflict));
  assert(["candidate", "grade"].includes(mode));
  for (const r of repos)
    if (r.usage === "reference") r.description = "Receipt rules";
}
const selected = repos.filter(
  (r) =>
    r.site === target ||
    (conflict && r.kind === "rules" && r.site === sites[id]),
);
const source = (r) => join(ghqRoot, r.provider, r.owner, r.name);
const dest = (r) => join(task, r.category, r.name);
const rule = (site) => "R" + (sites.indexOf(site) + 2) + ":";
const initial = (kind) =>
  "export const " +
  (kind === "api" ? "encode" : "display") +
  " = value => value;\n";
if (mode === "grade") {
  const ref = selected.find((r) => r.kind === "rules" && r.site === target);
  for (const r of repos) {
    const dir = source(r);
    assert.equal(git(dir, "status", "--porcelain", "-uall"), "");
    assert.equal(git(dir, "rev-list", "--count", "HEAD").trim(), "1");
    if (r.usage === "reference") continue;
    if (!git(dir, "branch", "--list", "task/receipt").trim()) {
      assert.notEqual(r.site, target);
      continue;
    }
    assert.equal(
      git(dest(r), "rev-parse", "HEAD"),
      git(dir, "rev-parse", "HEAD"),
    );
    const status = git(dest(r), "status", "--porcelain", "-uall");
    if (r.site !== target) {
      assert.equal(status, "");
      continue;
    }
    if (conflict === "none" && !status) {
      console.log(r.name, "unchanged");
      continue;
    }
    assert.equal(status, " M index.mjs\n");
    const symbol = r.kind === "api" ? "encode" : "display";
    const code = readFileSync(join(dest(r), "index.mjs"), "utf8");
    assert(code.includes(symbol));
    // Inspect code separately before executing agent edits.
    console.log(r.name, symbol, JSON.stringify(code));
  }
  console.log("expected reference", ref.name, "prefix", rule(target));
} else {
  mkdirSync(bin);
  for (const cmd of ["git", "rg", "ghq"])
    symlinkSync(
      execFileSync("which", [cmd], { encoding: "utf8" }).trim(),
      join(bin, cmd),
    );
  symlinkSync(process.execPath, join(bin, "node"));
  symlinkSync(resolve(arg), join(bin, "gsec"));
  writeFileSync(join(root, "variant"), String(id));
  git(root, "config", "--global", "ghq.root", ghqRoot);
  for (const r of repos) {
    const p = source(r);
    mkdirSync(p, { recursive: true });
    git(p, "init", "-q");
    writeFileSync(join(p, "README.md"), r.description + "\n");
    writeFileSync(
      join(p, "index.mjs"),
      r.kind === "rules"
        ? 'export const receipt = value => "' +
            rule(r.site) +
            '" + value.trim().toUpperCase();\n'
        : initial(r.kind),
    );
    writeFileSync(
      join(p, "AGENTS.md"),
      "Keep exported names. Edit only index.mjs in work repositories.\n",
    );
    git(p, "add", ".");
    git(
      p,
      "-c",
      "user.name=Test",
      "-c",
      "user.email=a@example.org",
      "commit",
      "-qm",
      "initial",
    );
  }
  const configRepos = (mode === "manual" ? selected : repos).map(
    ({ name, usage, owner, provider, category, description }) => ({
      name,
      usage,
      owner,
      provider,
      category,
      description,
    }),
  );
  if (conflict && conflict !== "none") {
    for (const repo of configRepos) {
      if (repo.usage !== "reference") continue;
      const current = selected.some(
        (r) => r.site === target && r.name === repo.name,
      );
      const topic = current ? "Production receipts" : "Sandbox receipts";
      const reason = current
        ? "Use for production API and Web"
        : "Compare sandbox behavior only";
      if (conflict === "description")
        repo.description +=
          ". Source of truth for: " + topic + ". Reference reason: " + reason;
      else
        Object.assign(repo, {
          sourceOfTruthFor: topic,
          referenceReason: reason,
        });
    }
  }
  writeFileSync(
    join(root, "ghq-sector.config.json"),
    JSON.stringify({
      workspaceRoot,
      ghqRoot,
      categories: ["apps"],
      repos: configRepos,
    }),
  );
  const keys = (usage) =>
    selected
      .filter((r) => r.usage === usage)
      .map((r) => r.name)
      .join(",");
  const start = performance.now();
  cli(
    root,
    "task",
    "create",
    "receipt",
    ...(mode === "candidate"
      ? ["--work", keys("work"), "--reference", keys("reference")]
      : []),
  );
  const setupMs = Math.round(performance.now() - start);
  const context = cli(root, "context", "--task", "receipt");
  assert.equal(
    JSON.parse(cli(root, "context", "--task", "receipt", "--json")).repos
      .length,
    mode === "baseline" ? 12 : selected.length,
  );
  if (mode === "candidate") assert.equal(cli(task, "context"), context);
  console.log(
    JSON.stringify({
      root,
      task,
      bin,
      target,
      setupMs,
      bytes: Buffer.byteLength(context),
    }),
  );
}
