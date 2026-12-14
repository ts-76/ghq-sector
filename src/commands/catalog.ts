import { loadTask } from "../workspace/tasks.js";
import { grepRepositories } from "../catalog/grep.js";
import {
  matches,
  matchesConfig,
  rank,
  selectRepository,
  type Filters,
} from "../catalog/query.js";
import { loadCatalog, refreshCatalog } from "../catalog/store.js";
import { resolveTaskContext } from "./task-context.js";
import {
  buildAgentContext,
  referenceMetadata,
  formatAgentContext,
} from "../workspace/generate-agents-md.js";

export type Operation = "index" | "list" | "search" | "grep" | "context";
interface Options extends Filters {
  json?: boolean;
  config?: string;
  task?: string;
  rebuild?: boolean;
  refresh?: boolean;
  limit?: number | string;
}

export async function runCatalog(
  op: Operation,
  term: string | undefined,
  options: Options,
) {
  if ((op === "search" || op === "grep") && !term?.trim())
    throw new Error("Specify a non-empty search term");
  if (
    options.usage !== undefined &&
    options.usage !== "work" &&
    options.usage !== "reference"
  )
    throw new Error("--usage must be work or reference");
  const limit = options.limit === undefined ? undefined : Number(options.limit);
  if (
    limit !== undefined &&
    (!Number.isSafeInteger(limit) ||
      limit < 1 ||
      !/^\d+$/.test(String(options.limit)))
  )
    throw new Error("--limit must be a positive integer");
  const { base, task } = await resolveTaskContext(options.config, options.task);
  const config = task === undefined ? base : await loadTask(base, task);
  const print = (data: unknown, text: string) =>
    process.stdout.write(
      options.json ? JSON.stringify(data, null, 2) + "\n" : text,
    );
  if (op === "index") {
    const { catalog, updated, unchanged } = await refreshCatalog(
      config,
      options.rebuild,
    );
    const missing = catalog.repositories
      .filter((r) => r.status !== "linked" && r.status !== "worktree")
      .map((r) => ({ path: r.path, status: r.status }));
    const warnings = catalog.repositories.flatMap((r) =>
      r.warnings.map((w) => r.path + ": " + w),
    );
    const total = catalog.repositories.length;
    print(
      { total, updated, unchanged, missing, warnings },
      [
        `${total} repositories: ${updated} updated, ${unchanged} unchanged`,
        ...missing.map((r) => r.path + ": " + r.status),
        ...warnings,
      ].join("\n") + "\n",
    );
    return;
  }
  const workspaceMap = op === "context" && term === undefined;
  const configOnly =
    !options.refresh &&
    !options.language &&
    !options.technology &&
    !options.dependency &&
    !options.has;
  if (workspaceMap && configOnly) {
    return printMap(
      config.repos.filter((repo) => matchesConfig(repo, options)),
    );
  }
  async function printMap(repos: typeof config.repos) {
    const selected = { ...config, repos };
    if (options.json) print(await buildAgentContext(selected), "");
    else process.stdout.write(await formatAgentContext(selected));
  }
  const catalog = options.refresh
    ? (await refreshCatalog(config)).catalog
    : await loadCatalog(config);
  // Editing guidance always comes from config, even with an existing index.
  const repositories = catalog.repositories.map((entry, i) => ({
    ...entry,
    ...referenceMetadata(config.repos[i]),
    ...(config.repos[i].usage && { usage: config.repos[i].usage }),
  }));
  const selected = () =>
    config.repos.filter((_, i) => matches(repositories[i], options));
  if (workspaceMap) return printMap(selected());
  if (op === "context") {
    const r = selectRepository(
      repositories.filter((repo) => matches(repo, options)),
      term!,
    );
    const { fingerprint: _, ...detail } = r;
    const fields = Object.entries(detail).map(
      ([key, value]) =>
        key +
        ": " +
        (Array.isArray(value)
          ? value
              .map((v) =>
                typeof v === "string" ? v : v.name + " (" + v.source + ")",
              )
              .join(", ")
          : (value ?? "—")),
    );
    print(detail, fields.join("\n") + "\n");
    return;
  }
  if (op === "grep") {
    const result = await grepRepositories(
      {
        ...config,
        repos: selected(),
      },
      term!,
      limit,
    );
    print(
      result,
      result.hits
        .map(
          (h) =>
            h.repository + "/" + h.file + ":" + h.line + ":" + h.text + "\n",
        )
        .join(""),
    );
    if (result.truncated) console.error("Results truncated by --limit");
    if (!options.json && result.missing.length)
      console.error("Skipped missing sources: " + result.missing.join(", "));
    return;
  }
  const results = repositories
    .filter((r) => matches(r, options))
    .map((r) => {
      const summary = {
        id: r.id,
        path: r.path,
        name: r.name,
        category: r.category,
        ...(r.usage && { usage: r.usage }),
        ...referenceMetadata(r),
        tags: r.tags,
        description: r.description,
        status: r.status,
      };
      return { ...summary, ...(op === "search" ? rank(r, term!) : {}) };
    })
    .filter((r) => r.score !== 0);
  if (op === "search") results.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  if (limit !== undefined && results.length > limit) {
    results.length = limit;
    console.error("Results truncated by --limit");
  }
  print(
    results,
    results
      .map(
        (r) =>
          [
            r.path,
            r.usage && "usage: " + r.usage,
            r.description,
            r.sourceOfTruthFor && "source of truth for: " + r.sourceOfTruthFor,
            r.referenceReason && "reference reason: " + r.referenceReason,
            r.tags.map((t) => "#" + t).join(" "),
            r.status === "linked" ? "" : r.status,
            r.reasons?.length ? "match: " + r.reasons.join(", ") : "",
          ]
            .filter(Boolean)
            .join("  ") + "\n",
      )
      .join(""),
  );
}
