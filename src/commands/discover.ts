import { readdir } from "node:fs/promises";
import path from "node:path";
import { CONFIG_CANDIDATES, loadConfig } from "../config/load-config.js";
import { resolveConfigForCurrentMachine } from "../config/machine-paths.js";
import { getGhqRoot } from "../shared/ghq.js";
import { expandHome } from "../shared/paths.js";
import { assertDirectory, statIfPresent } from "../workspace/safe-links.js";
import { verifyCheckout } from "../workspace/tasks.js";
import { DEFAULT_CATEGORIES } from "../shared/constants.js";

async function children(dir: string) {
  return (await readdir(dir, { withFileTypes: true }))
    .filter(
      (e) =>
        e.isDirectory() &&
        !e.name.startsWith(".") &&
        !e.name.includes("\\") &&
        ![...e.name].some((c) => c.charCodeAt(0) < 32),
    )
    .map((e) => e.name)
    .sort();
}

export async function discover(options: {
  config?: string;
  ghqRoot?: string;
  json?: boolean;
}) {
  const files = new Set(await readdir(process.cwd()));
  const existing =
    options.config !== undefined ||
    CONFIG_CANDIDATES.some((file) => files.has(file));
  const config = existing
    ? (await loadConfig(options.config)).config
    : undefined;
  const detected =
    options.ghqRoot ??
    (config
      ? (await resolveConfigForCurrentMachine(config)).ghqRoot
      : await getGhqRoot().catch(() => null));
  if (!detected) throw new Error("Specify --ghq-root or install ghq");
  const root = path.resolve(expandHome(detected));
  await assertDirectory(root, root);
  const categories: readonly string[] =
    config?.categories ?? DEFAULT_CATEGORIES;
  const known = new Set(
    config?.repos.map((r) => [r.provider, r.owner, r.name].join("/")),
  );
  const keyOf = (r: { category: string; name: string }) =>
    (r.category + "/" + r.name).normalize("NFD").toLowerCase();
  const occupied = new Set(config?.repos.map(keyOf));
  const conflicts = new Set<string>();
  const suggestions = [];
  const skipped: string[] = [];
  for (const provider of await children(root)) {
    for (const owner of await children(path.join(root, provider))) {
      for (const name of await children(path.join(root, provider, owner))) {
        const id = [provider, owner, name].join("/");
        const dir = path.join(root, id);
        if (known.has(id) || !(await statIfPresent(path.join(dir, ".git"))))
          continue;
        try {
          await verifyCheckout(dir);
        } catch {
          skipped.push(id);
          continue;
        }
        const files = new Set(await readdir(dir));
        const hints: [string, string[]][] = [
          ["tools", ["cli", "cmd", "bin"]],
          ["apps", ["apps", "app", "pages", "vite.config.ts"]],
          ["libraries", ["lib", "packages"]],
          ["docs", ["mkdocs.yml", "docusaurus.config.ts", "book.toml"]],
        ];
        const hint = hints.find(
          ([cat, markers]) =>
            categories.includes(cat) && markers.some((f) => files.has(f)),
        );
        const category =
          hint?.[0] ??
          (config?.defaults?.category &&
          categories.includes(config.defaults.category)
            ? config.defaults.category
            : categories[0]);
        if (!category) throw new Error("Configure at least one category");
        const key = keyOf({ category, name });
        if (occupied.has(key)) conflicts.add(key);
        suggestions.push({
          repo: { provider, owner, name, category },
          reason: hint
            ? "marker: " + hint[1].find((f) => files.has(f))
            : "default category",
          conflict: false,
        });
        occupied.add(key);
      }
    }
  }
  for (const item of suggestions)
    item.conflict = conflicts.has(keyOf(item.repo));
  const result = { ghqRoot: root, configFound: !!config, suggestions, skipped };
  console.log(
    options.json
      ? JSON.stringify(result, null, 2)
      : [
          ...suggestions.map(
            ({ repo: r, reason, conflict }) =>
              [r.provider, r.owner, r.name].join("/") +
              " -> " +
              r.category +
              " (" +
              reason +
              ")" +
              (conflict ? " [path conflict]" : ""),
          ),
          ...skipped.map((id) => "Skipped: " + id),
        ].join("\n"),
  );
}
