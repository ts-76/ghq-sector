import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { parse as parseToml } from "smol-toml";
import { load } from "js-yaml";
import type { GhqWsRepoConfig } from "../config/schema.js";
import { extractReadmeSummary } from "../workspace/generate-agents-md.js";
import { statIfPresent } from "../workspace/safe-links.js";
import type { Repository } from "./model.js";

const run = promisify(execFile);
const managers: Record<string, string> = {
  "bun.lock": "bun",
  "bun.lockb": "bun",
  "package-lock.json": "npm",
  "pnpm-lock.yaml": "pnpm",
  "yarn.lock": "yarn",
  "go.mod": "go",
  "Cargo.toml": "cargo",
  "pyproject.toml": "python",
  "uv.lock": "uv",
};
const markers: Record<string, string> = {
  "wrangler.jsonc": "cloudflare-workers",
  "wrangler.toml": "cloudflare-workers",
  "wrangler.json": "cloudflare-workers",
  "vite.config.ts": "vite",
  "vite.config.js": "vite",
  "vite.config.mts": "vite",
  "tsconfig.json": "typescript",
};
const readmes = ["README.md", "README.ja.md", "readme.md"];
const inputs = [
  ...Object.keys(managers),
  ...Object.keys(markers),
  ...readmes,
  "AGENTS.md",
  "CLAUDE.md",
  "package.json",
  "pnpm-workspace.yaml",
];
const packages = new Set([
  "react",
  "vue",
  "svelte",
  "hono",
  "next",
  "nuxt",
  "astro",
  "vite",
  "typescript",
  "express",
  "@sveltejs/kit",
  "@cloudflare/workers-types",
  "wrangler",
  "vitest",
  "tailwindcss",
]);
const unique = (values: string[]) => [...new Set(values)].sort();
export const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

async function directories(folder: string) {
  if (!(await statIfPresent(folder))?.isDirectory()) return [];
  return (await readdir(folder, { withFileTypes: true }))
    .filter(
      (d) =>
        d.isDirectory() && !d.name.startsWith(".") && d.name !== "node_modules",
    )
    .map((d) => d.name)
    .sort();
}

// Only walk literal workspace segments and single-star segments. Never traverse symlinks.
async function workspaceDirs(
  root: string,
  patterns: unknown,
  warnings: string[],
) {
  if (!Array.isArray(patterns)) return [];
  const result = new Set<string>();
  for (const pattern of patterns) {
    if (typeof pattern !== "string") continue;
    if (pattern === ".") continue; // The root package is already indexed.
    const parts = pattern.replace(/^\.\//, "").replace(/\/$/, "").split("/");
    if (
      parts.length > 8 ||
      parts.some(
        (part) =>
          part !== "*" &&
          (!/^[\w@-][\w@.-]*$/.test(part) || part === "node_modules"),
      )
    ) {
      warnings.push("unsupported workspace pattern");
      continue;
    }
    let parents = [""];
    for (const part of parts) {
      const next: string[] = [];
      for (const parent of parents) {
        const dir = path.join(root, parent);
        const names =
          part === "*"
            ? await directories(dir)
            : (await statIfPresent(path.join(dir, part)))?.isDirectory()
              ? [part]
              : [];
        for (const name of names) next.push(path.posix.join(parent, name));
      }
      parents = next;
    }
    for (const dir of parents) result.add(dir);
  }
  return [...result].sort();
}

async function gitInfo(root: string, warnings: string[]) {
  const git = await statIfPresent(path.join(root, ".git"));
  if (!git || git.isSymbolicLink()) return null;
  try {
    const { stdout } = await run(
      "git",
      [
        "--no-pager",
        "--no-optional-locks",
        "-C",
        path.resolve(root),
        "log",
        "-1",
        "--no-show-signature",
        "--format=%H %cI",
        "HEAD",
        "--",
      ],
      {
        timeout: 3000,
        env: {
          ...process.env,
          GIT_DIR: path.resolve(root, ".git"),
          GIT_WORK_TREE: path.resolve(root),
          GIT_NO_LAZY_FETCH: "1",
          GIT_TERMINAL_PROMPT: "0",
        },
      },
    );
    const [head, date] = stdout.trim().split(" ");
    if (!/^[a-f0-9]{40,64}$/.test(head) || !date)
      throw new Error("Unexpected git log output");
    return { head, date };
  } catch {
    warnings.push("Git history unavailable");
    return null;
  }
}

function parsePackage(raw: string, filename: string, warnings: string[]) {
  try {
    const pkg = JSON.parse(raw);
    if (pkg && typeof pkg === "object" && !Array.isArray(pkg))
      return pkg as Record<string, unknown>;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  warnings.push("Invalid " + filename);
  return {};
}

function keys(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? Object.keys(value).filter((name) => /^[@\w][@\w./:+-]{0,159}$/.test(name))
    : [];
}

function otherDependencies(file: string, raw: string, warnings: string[]) {
  const deps: string[] = [];
  const dev: string[] = [];
  if (file === "go.mod") {
    let group = false;
    for (const line of raw.split(/\r?\n/)) {
      const text = line.trim();
      if (/^require\s+\(/.test(text)) {
        group = true;
        continue;
      }
      if (text === ")") {
        group = false;
        continue;
      }
      if (group || /^require\s/.test(text)) {
        const name = text.replace(/^require\s+/, "").split(/\s+/)[0];
        if (/^[\w][\w./+-]*$/.test(name)) deps.push(name);
      }
    }
  } else {
    try {
      const data = parseToml(raw);
      if (file === "Cargo.toml") {
        deps.push(
          ...keys(data.dependencies),
          ...keys(data["build-dependencies"]),
        );
        dev.push(...keys(data["dev-dependencies"]));
      } else {
        const py = data as {
          project?: { dependencies?: unknown };
          tool?: { poetry?: { dependencies?: unknown } };
        };
        const list = py.project?.dependencies;
        if (Array.isArray(list))
          for (const value of list) {
            const name =
              typeof value === "string"
                ? value.trim().match(/^[a-zA-Z0-9_.-]+/)?.[0]
                : undefined;
            if (name) deps.push(name);
          }
        deps.push(
          ...keys(py.tool?.poetry?.dependencies).filter((x) => x !== "python"),
        );
      }
    } catch {
      warnings.push("Invalid " + file);
    }
  }
  return { deps, dev };
}

export async function inspectRepository(
  root: string,
  repo: GhqWsRepoConfig,
  status: Repository["status"],
  previous?: Repository,
): Promise<Repository> {
  const warnings: string[] = [];
  const stamps: unknown[] = [];
  const files: string[] = [];
  const skills: string[] = [];
  const workflows: string[] = [];
  const readable = new Set<string>();
  async function record(file: string) {
    const stat = await statIfPresent(path.join(root, file));
    if (!stat?.isFile()) return false;
    files.push(file);
    stamps.push([file, stat.size, stat.mtimeMs, stat.ctimeMs]);
    if (stat.size <= 1024 * 1024) readable.add(file);
    else if (
      [
        "package.json",
        "go.mod",
        "Cargo.toml",
        "pyproject.toml",
        "pnpm-workspace.yaml",
        ...readmes,
      ].includes(path.posix.basename(file))
    )
      warnings.push("Metadata over 1 MiB: " + file);
    return true;
  }
  const read = async (file: string) =>
    readable.has(file) ? readFile(path.join(root, file), "utf8") : "";
  const exists = status !== "missing-source";
  const git = exists ? await gitInfo(root, warnings) : null;
  let pkg: Record<string, unknown> = {};
  if (exists) {
    for (const file of inputs) await record(file);
    if (readable.has("package.json"))
      pkg = parsePackage(await read("package.json"), "package.json", warnings);
    const ws = pkg.workspaces;
    const patterns = Array.isArray(ws)
      ? ws
      : (ws as { packages?: unknown } | null)?.packages;
    let pnpm: unknown;
    if (readable.has("pnpm-workspace.yaml")) {
      try {
        const parsed = load(await read("pnpm-workspace.yaml"), {
          maxAliases: 0,
        });
        if (parsed && typeof parsed === "object" && "packages" in parsed)
          pnpm = parsed.packages;
      } catch {
        warnings.push("Invalid pnpm-workspace.yaml");
      }
    }
    for (const dir of await workspaceDirs(root, pnpm ?? patterns, warnings)) {
      for (const name of [
        "package.json",
        "tsconfig.json",
        "wrangler.jsonc",
        "wrangler.toml",
        "wrangler.json",
        "vite.config.ts",
        "vite.config.js",
      ])
        await record(dir + "/" + name);
    }
    for (const base of [".agents", ".claude", ".github"]) {
      if (!(await statIfPresent(path.join(root, base)))?.isDirectory())
        continue;
      if (base === ".github") {
        const dir = path.join(root, base, "workflows");
        if ((await statIfPresent(dir))?.isDirectory()) {
          for (const name of (await readdir(dir)).sort())
            if (
              /\.ya?ml$/.test(name) &&
              (await record(".github/workflows/" + name))
            )
              workflows.push(name);
        }
      } else {
        for (const name of await directories(path.join(root, base, "skills"))) {
          const skill = base + "/skills/" + name + "/SKILL.md";
          if (await record(skill)) skills.push(skill);
        }
      }
    }
  }
  const fingerprint = hash([root, repo, status, git, stamps, warnings]);
  if (previous?.fingerprint === fingerprint) return previous;
  const languages: string[] = [],
    packageManagers: string[] = [],
    dependencies: string[] = [],
    devDependencies: string[] = [],
    scripts: string[] = [];
  const technologies: Repository["technologies"] = [];
  for (const file of files) {
    const name = path.posix.basename(file);
    if (managers[name]) packageManagers.push(managers[name]);
    if (markers[name]) technologies.push({ name: markers[name], source: file });
    if (name === "tsconfig.json") languages.push("TypeScript");
    if (name === "package.json") {
      const data =
        file === name ? pkg : parsePackage(await read(file), file, warnings);
      const deps = [
        ...keys(data.dependencies),
        ...keys(data.peerDependencies),
        ...keys(data.optionalDependencies),
      ];
      const dev = keys(data.devDependencies);
      dependencies.push(...deps);
      devDependencies.push(...dev);
      scripts.push(...keys(data.scripts));
      languages.push("JavaScript");
      const manager =
        typeof data.packageManager === "string"
          ? data.packageManager.split("@")[0]
          : "";
      if (["npm", "bun", "pnpm", "yarn"].includes(manager))
        packageManagers.push(manager);
      for (const dep of unique([...deps, ...dev])) {
        if (packages.has(dep)) technologies.push({ name: dep, source: file });
        if (dep === "typescript") languages.push("TypeScript");
        if (dep === "svelte") languages.push("Svelte");
        if (dep === "vue") languages.push("Vue");
      }
    }
    if (["go.mod", "Cargo.toml", "pyproject.toml"].includes(name)) {
      const { deps, dev } = otherDependencies(name, await read(file), warnings);
      dependencies.push(...deps);
      devDependencies.push(...dev);
    }
    if (name === "go.mod") languages.push("Go");
    if (name === "Cargo.toml") languages.push("Rust");
    if (name === "pyproject.toml") languages.push("Python");
  }
  let readme = "";
  for (const name of readmes) {
    readme = extractReadmeSummary(await read(name)) ?? "";
    if (readme) break;
  }
  const summary = (text: string) => {
    // Avoid retaining common credential-bearing URLs or assignment lines.
    if (
      /https?:\/\/[^\s/]*@|(?:token|password|api[_-]?key|secret)\s*[:=]|-----BEGIN .*PRIVATE KEY-----/i.test(
        text,
      )
    )
      return "";
    return text.replace(/\s+/g, " ").trim().slice(0, 240);
  };
  return {
    id: [repo.provider, repo.owner, repo.name].join("/"),
    path: path.posix.join(repo.category, repo.name),
    category: repo.category,
    name: repo.name,
    tags: repo.tags ?? [],
    description:
      summary(repo.description || "") ||
      summary(typeof pkg.description === "string" ? pkg.description : "") ||
      summary(readme),
    readme: summary(readme),
    languages: unique(languages),
    packageManagers: unique(packageManagers),
    dependencies: unique(dependencies),
    devDependencies: unique(devDependencies),
    scripts: unique(scripts),
    technologies,
    files,
    instructions: files.filter((f) => f === "AGENTS.md" || f === "CLAUDE.md"),
    skills,
    workflows,
    head: git?.head ?? null,
    lastCommit: git?.date ?? null,
    status,
    warnings: unique(warnings),
    fingerprint,
    indexedAt: new Date().toISOString(),
  };
}
