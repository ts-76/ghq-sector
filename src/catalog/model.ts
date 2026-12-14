import * as v from "valibot";

const strings = v.array(v.string());
const entry = v.object({
  id: v.string(),
  path: v.string(),
  category: v.string(),
  name: v.string(),
  tags: strings,
  description: v.string(),
  readme: v.string(),
  languages: strings,
  packageManagers: strings,
  dependencies: strings,
  devDependencies: strings,
  scripts: strings,
  technologies: v.array(v.object({ name: v.string(), source: v.string() })),
  files: strings,
  instructions: strings,
  skills: strings,
  workflows: strings,
  head: v.nullable(v.string()),
  lastCommit: v.nullable(v.string()),
  status: v.picklist([
    "linked",
    "worktree",
    "missing-source",
    "missing-link",
    "unexpected-link",
  ]),
  warnings: strings,
  fingerprint: v.string(),
  indexedAt: v.string(),
});
export const catalogSchema = v.object({
  schemaVersion: v.literal(1),
  generatedAt: v.string(),
  configHash: v.string(),
  repositories: v.array(entry),
});
export type Repository = v.InferOutput<typeof entry>;
export type Catalog = v.InferOutput<typeof catalogSchema>;
