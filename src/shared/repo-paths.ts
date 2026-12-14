import path from "node:path";
import type { GhqWsConfig, GhqWsRepoConfig } from "../config/schema.js";

export function getRepoSourcePath(ghqRoot: string, repo: GhqWsRepoConfig) {
  return path.join(ghqRoot, repo.provider, repo.owner, repo.name);
}

export function getRepoDestinationPath(
  workspaceRoot: string,
  repo: GhqWsRepoConfig,
) {
  return path.join(workspaceRoot, repo.category, repo.name);
}

export function activeSource(config: GhqWsConfig, repo: GhqWsRepoConfig) {
  return config.taskName && repo.usage === "work"
    ? getRepoDestinationPath(config.workspaceRoot, repo)
    : getRepoSourcePath(config.ghqRoot, repo);
}
