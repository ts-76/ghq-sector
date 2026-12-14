import type { GhqWsRepoConfig } from "../config/schema.js";
import type { Repository } from "./model.js";

export interface Filters {
  category?: string;
  usage?: string;
  tag?: string;
  language?: string;
  technology?: string;
  dependency?: string;
  has?: string;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
function hasFile(repo: Repository, name: string) {
  switch (name.toLowerCase()) {
    case "agents-md":
      return repo.instructions.includes("AGENTS.md");
    case "claude-md":
      return repo.instructions.includes("CLAUDE.md");
    case "readme":
      return repo.files.some((f) => /^readme(\.ja)?\.md$/i.test(f));
    case "ci":
      return repo.workflows.length > 0;
    case "skills":
      return repo.skills.length > 0;
    default:
      return repo.files.some((f) => same(f, name));
  }
}

export function matchesConfig(
  r: Pick<GhqWsRepoConfig, "category" | "tags" | "usage">,
  f: Filters,
) {
  const { tag } = f;
  return (
    (!f.category || same(r.category, f.category)) &&
    (!f.usage || r.usage === f.usage) &&
    (!tag || (r.tags ?? []).some((t) => same(t, tag)))
  );
}

export function matches(
  r: Repository & Pick<GhqWsRepoConfig, "usage">,
  f: Filters,
) {
  const includes = (values: string[], value?: string) =>
    !value || values.some((item) => same(item, value));
  return (
    matchesConfig(r, f) &&
    includes(r.languages, f.language) &&
    includes(
      r.technologies.map((t) => t.name),
      f.technology,
    ) &&
    includes([...r.dependencies, ...r.devDependencies], f.dependency) &&
    (!f.has || hasFile(r, f.has))
  );
}

export function rank(
  r: Repository & Pick<GhqWsRepoConfig, "sourceOfTruthFor" | "referenceReason">,
  query: string,
) {
  const q = query.trim().toLowerCase();
  if (!q) throw new Error("Specify a non-empty search term");
  const reasons: string[] = [];
  let score = 0;
  function match(reason: string, weight: number, ...values: string[]) {
    if (values.some((s) => s.toLowerCase().includes(q))) {
      reasons.push(reason);
      score = Math.max(score, weight);
    }
  }
  if (r.sourceOfTruthFor)
    match(
      "source of truth",
      same(r.sourceOfTruthFor, q) ? 110 : 95,
      r.sourceOfTruthFor,
    );
  if (r.referenceReason) match("reference reason", 75, r.referenceReason);
  match("name", same(r.name, q) ? 100 : 80, r.name);
  match("tag", r.tags.some((t) => same(t, q)) ? 90 : 70, ...r.tags);
  const deps = [...r.dependencies, ...r.devDependencies];
  match("dependency", deps.some((d) => same(d, q)) ? 85 : 65, ...deps);
  match("technology", 70, ...r.technologies.map((t) => t.name));
  match("description", 60, r.description);
  match("language", 55, ...r.languages);
  match("package manager", 50, ...r.packageManagers);
  match("path", 45, r.path, r.id);
  match("README", 30, r.readme);
  match("skill", 25, ...r.skills);
  return { score, reasons };
}

export function selectRepository<
  T extends Pick<Repository, "id" | "path" | "name">,
>(repos: T[], key: string) {
  const exact = repos.filter((r) => r.path === key || r.id === key);
  const found = exact.length ? exact : repos.filter((r) => r.name === key);
  if (!found.length) throw new Error("Unknown repository: " + key);
  if (found.length !== 1)
    throw new Error(
      "Ambiguous repository. Use one of: " +
        found.map((r) => r.path).join(", "),
    );
  return found[0];
}
