import { grepRepositories } from "../catalog/grep.js";
import {
  matches,
  rank,
  selectRepository,
  type Filters,
} from "../catalog/query.js";
import { loadCatalog, refreshCatalog } from "../catalog/store.js";
import { loadConfig } from "../config/load-config.js";
import { resolveConfigForCurrentMachine } from "../config/machine-paths.js";
import {
  buildAgentContext,
  buildAgentsMdSection,
} from "../workspace/generate-agents-md.js";

export type Operation = "index" | "list" | "search" | "grep" | "context";
interface Options extends Filters {
  json?: boolean;
  config?: string;
  rebuild?: boolean;
  refresh?: boolean;
}

export async function runCatalog(
  op: Operation,
  term: string | undefined,
  options: Options,
) {
  if ((op === "search" || op === "grep") && !term?.trim())
    throw new Error("Specify a non-empty search term");
  const loaded = await loadConfig(options.config);
  const config = await resolveConfigForCurrentMachine(loaded.config);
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
      .filter((r) => r.status !== "linked")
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
  if (op === "context" && term === undefined) {
    if (options.json) print(await buildAgentContext(config), "");
    else process.stdout.write(await buildAgentsMdSection(config));
    return;
  }
  const { repositories } = options.refresh
    ? (await refreshCatalog(config)).catalog
    : await loadCatalog(config);
  if (op === "context") {
    const r = selectRepository(repositories, term!);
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
        repos: config.repos.filter((_, i) => matches(repositories[i], options)),
      },
      term!,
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
        tags: r.tags,
        description: r.description,
        status: r.status,
      };
      return { ...summary, ...(op === "search" ? rank(r, term!) : {}) };
    })
    .filter((r) => r.score !== 0);
  if (op === "search") results.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  print(
    results,
    results
      .map(
        (r) =>
          [
            r.path,
            r.description,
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
