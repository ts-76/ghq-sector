import type { GhqWsConfig, GhqWsRepoConfig } from "../config/schema.js";
import { selectRepository } from "../catalog/query.js";

export interface TaskSelection {
  work: string[];
  reference: string[];
}

export function parseSelection(options: {
  work?: string | string[];
  reference?: string | string[];
}): TaskSelection | undefined {
  if (options.work === undefined && options.reference === undefined)
    return undefined;
  const split = (input: string | string[] | undefined) =>
    [input ?? []].flat().flatMap((s) => {
      if (typeof s !== "string") throw new Error("Expected a repository name");
      return s.split(",").map((x) => x.trim());
    });
  return { work: split(options.work), reference: split(options.reference) };
}

export function selectTaskRepos(base: GhqWsConfig, selection?: TaskSelection) {
  if (selection === undefined)
    return base.repos.filter((r) => r.usage !== undefined);
  const candidates = base.repos.map((repo) => ({
    repo,
    name: repo.name,
    path: repo.category + "/" + repo.name,
    id: [repo.provider, repo.owner, repo.name].join("/"),
  }));
  const selected = new Map<GhqWsRepoConfig, "work" | "reference">();
  for (const usage of ["work", "reference"] as const) {
    const keys = selection?.[usage];
    if (!Array.isArray(keys)) throw new Error("Invalid task selection");
    for (const key of keys) {
      if (typeof key !== "string" || !key.trim())
        throw new Error("Empty repository selector");
      const { repo } = selectRepository(candidates, key);
      if (selected.has(repo))
        throw new Error("Duplicate task repository: " + key);
      if (usage === "work" && repo.usage === "reference")
        throw new Error("Cannot edit reference repository: " + key);
      selected.set(repo, usage);
    }
  }
  if (!selection.work.length)
    throw new Error("Explicit selection requires --work");
  return base.repos
    .filter((r) => selected.has(r))
    .map((repo) => ({ ...repo, usage: selected.get(repo)! }));
}
