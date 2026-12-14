import { readlink } from "node:fs/promises";
import path from "node:path";
import type { GhqWsConfig, GhqWsRepoConfig } from "../config/schema.js";
import { getRepoDestinationPath, activeSource } from "../shared/repo-paths.js";
import { assertSafePath, statIfPresent } from "../workspace/safe-links.js";
import type { Repository } from "./model.js";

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

export async function availability(config: GhqWsConfig, repo: GhqWsRepoConfig) {
  const source = await checkedSource(config, repo);
  const link = getRepoDestinationPath(config.workspaceRoot, repo);
  await assertSafePath(config.workspaceRoot, link);
  const stat = await statIfPresent(link);
  const status: Repository["status"] = !source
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
  return { status, available: status === "linked" || status === "worktree" };
}
