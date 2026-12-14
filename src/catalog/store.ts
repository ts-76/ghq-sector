import { randomUUID } from "node:crypto";
import {
  mkdir,
  readFile,
  readlink,
  rename,
  unlink,
  open,
} from "node:fs/promises";
import path from "node:path";
import * as v from "valibot";
import type { GhqWsConfig, GhqWsRepoConfig } from "../config/schema.js";
import { getRepoDestinationPath, activeSource } from "../shared/repo-paths.js";
import {
  assertMetadataFile,
  assertSafePath,
  statIfPresent,
  withWorkspaceSyncLease,
} from "../workspace/safe-links.js";
import { mapRepositories } from "./map-repositories.js";
import { hash, inspectRepository } from "./metadata.js";
import { catalogSchema, type Catalog, type Repository } from "./model.js";

export const indexPath = (root: string) =>
  path.join(root, ".ghq-sector", "index.json");
function configHash(config: GhqWsConfig) {
  return hash([
    path.resolve(config.workspaceRoot),
    path.resolve(config.ghqRoot),
    config.repos,
  ]);
}

async function readIndex(root: string) {
  const file = indexPath(root);
  await assertMetadataFile(root, file);
  if (!(await statIfPresent(file))) return null;
  const raw = await readFile(file, "utf8");
  try {
    const parsed = v.safeParse(catalogSchema, JSON.parse(raw));
    if (parsed.success) return parsed.output;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  throw new Error(
    "Invalid catalog at " +
      file +
      ". Move it aside or run gsec index --rebuild.",
  );
}

// Never take filesystem arguments from the disposable index.
export async function checkedSource(
  config: GhqWsConfig,
  repo: GhqWsRepoConfig,
) {
  const source = activeSource(config, repo);
  for (const value of [repo.provider, repo.owner, repo.name, repo.category]) {
    if (value.split(/[\\/]/).some((s) => !s || s === "." || s === ".."))
      throw new Error("Invalid repository path: " + value);
  }
  await assertSafePath(
    config.taskName && repo.usage === "work"
      ? config.workspaceRoot
      : config.ghqRoot,
    source,
  );
  const stat = await statIfPresent(source);
  if (stat && !stat.isDirectory())
    throw new Error("Expected a repository directory: " + source);
  return stat ? source : null;
}

async function inspect(
  config: GhqWsConfig,
  repo: GhqWsRepoConfig,
  prior?: Repository,
) {
  const source = await checkedSource(config, repo);
  const link = getRepoDestinationPath(config.workspaceRoot, repo);
  await assertSafePath(config.workspaceRoot, link);
  const stat = await statIfPresent(link);
  const status = !source
    ? "missing-source"
    : config.taskName && repo.usage === "work"
      ? "worktree"
      : !stat
        ? "missing-link"
        : stat.isSymbolicLink() &&
            path.resolve(path.dirname(link), await readlink(link)) ===
              path.resolve(source)
          ? "linked"
          : "unexpected-link";
  return inspectRepository(activeSource(config, repo), repo, status, prior);
}

async function build(config: GhqWsConfig, previous: Catalog | null) {
  const entries = new Map(previous?.repositories.map((r) => [r.path, r]));
  let unchanged = 0;
  const repositories = await mapRepositories(config.repos, async (repo) => {
    const prior = entries.get(path.posix.join(repo.category, repo.name));
    const entry = await inspect(config, repo, prior);
    if (entry === prior) unchanged++;
    return entry;
  });
  const catalog: Catalog = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    configHash: configHash(config),
    repositories,
  };
  return { catalog, unchanged, updated: repositories.length - unchanged };
}

export async function catalogFreshness(config: GhqWsConfig) {
  const previous = await readIndex(config.workspaceRoot);
  if (!previous) return { state: "missing", updated: config.repos.length };
  const { updated } = await build(config, previous);
  return {
    state:
      updated || previous.configHash !== configHash(config)
        ? "stale"
        : "current",
    updated,
  };
}

export async function loadCatalog(config: GhqWsConfig) {
  const cached = await readIndex(config.workspaceRoot);
  if (
    cached?.configHash === configHash(config) &&
    cached.repositories.length === config.repos.length &&
    cached.repositories.every((entry, i) => {
      const repo = config.repos[i];
      return (
        entry.path === path.posix.join(repo.category, repo.name) &&
        entry.id === [repo.provider, repo.owner, repo.name].join("/")
      );
    })
  )
    return cached;
  return (await build(config, cached)).catalog;
}

// Called from sync under the same workspace lease as the link manifests.
export async function refreshUnderLease(config: GhqWsConfig, rebuild = false) {
  const root = config.workspaceRoot;
  const file = indexPath(root);
  await assertMetadataFile(root, file);
  const previous = rebuild ? null : await readIndex(root);
  const result = await build(config, previous);
  if (
    previous &&
    result.updated === 0 &&
    previous.configHash === result.catalog.configHash &&
    previous.repositories.length === result.catalog.repositories.length
  )
    return { ...result, catalog: previous };
  await mkdir(path.dirname(file), { recursive: true });
  const temp = file + "." + randomUUID() + ".tmp";
  await assertMetadataFile(root, file);
  const handle = await open(temp, "wx", 0o600);
  try {
    try {
      await handle.writeFile(
        JSON.stringify(result.catalog, null, 2) + "\n",
        "utf8",
      );
    } finally {
      await handle.close();
    }
    await assertMetadataFile(root, file);
    await rename(temp, file);
  } catch (error) {
    await unlink(temp);
    throw error;
  }
  return result;
}

export function refreshCatalog(config: GhqWsConfig, rebuild = false) {
  return withWorkspaceSyncLease(config.workspaceRoot, () =>
    refreshUnderLease(config, rebuild),
  );
}
