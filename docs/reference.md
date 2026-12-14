# ghq-sector reference

[README](../README.md) · [日本語](./reference.ja.md)

[Config example](#set-up-with-a-config-file) · [Search](#repository-search) · [Commands](#commands) · [Configuration](#config-file) · [Skills](#included-skills)

Install with `npm install -g ghq-sector` to use the `gsec` shorthand, or substitute `npx ghq-sector` or `bunx ghq-sector` in the examples.

GitHub CLI (`gh`) enables account-based repository suggestions and owner selection.

## Install with Nix

With `nix-command` and `flakes` enabled, try the CLI, open a temporary shell, or install it in your profile on Apple Silicon macOS or Linux (x86_64 and ARM64).

```sh
nix run github:ts-76/ghq-sector -- --help
nix shell github:ts-76/ghq-sector
nix profile add github:ts-76/ghq-sector
```

The flake provides `gsec` and `ghq-sector` from a pinned npm release, including the local editor. It supplies Node.js, ghq, Git, ripgrep and GitHub CLI. Sign in with `gh auth login` for account-aware features. In another flake, use `packages.${system}.default`.

## Windows note

`ghq-sector` creates symlinks in the workspace. On Windows, creating symlinks may require either:

- an elevated shell (Run as Administrator), or
- Windows Developer Mode enabled

If `gsec sync` or `gsec apply` fails with `EPERM: operation not permitted, symlink ...`, rerun the command from an elevated shell or enable Developer Mode first.

## Set up with a config file

Save this as `ghq-sector.config.json` in an empty directory. Replace `acme` and the repository names with your own. Use `description` to tell the agent which changes belong in each repository.

```json
{
  "ghqRoot": "~/ghq",
  "workspaceRoot": "~/workspace/orders",
  "categories": ["apps", "services", "docs"],
  "repos": [
    { "provider": "github.com", "owner": "acme", "name": "web", "category": "apps", "description": "Order history UI and API client" },
    { "provider": "github.com", "owner": "acme", "name": "orders", "category": "services", "description": "Order API and response schema" },
    { "provider": "github.com", "owner": "acme", "name": "handbook", "category": "docs", "description": "Public API examples" }
  ]
}
```

```bash
npx ghq-sector apply
npx ghq-sector doctor
cd ~/workspace/orders
```

```text
~/workspace/orders/
├── AGENTS.md
├── apps/
│   └── web       → ~/ghq/github.com/acme/web
├── services/
│   └── orders    → ~/ghq/github.com/acme/orders
└── docs/
    └── handbook  → ~/ghq/github.com/acme/handbook
```

`apply` clones missing repositories, creates links, and generates `AGENTS.md`. Check the links with `doctor`, then start your agent in the workspace root and try this prompt.

> Read the root AGENTS.md and each repository’s instructions. If we add deliveryDate to the order response, where will it affect the UI and public docs? List the files and tests for each repository before making any edits.

If your agent cannot follow a link, check whether it has access to the target checkout. Workspaces pointing to the same clone share uncommitted changes.

### Customize the agent’s context

- Optionally set `repos[].usage` in the config or the editor’s Usage selector. Use `work` for intended edits and `reference` for consultation only. When omitted, confirm scope from the task. This guidance leaves filesystem permissions unchanged.

- `sync`, `apply`, and `clone` refresh the root `AGENTS.md`. Keep team rules outside the `<!-- ghq-sector:start -->` and `<!-- ghq-sector:end -->` markers so they survive sync.
- Run `gsec context` from the config directory for the repository map. Set `repos[].description` (up to 120 characters). Otherwise ghq-sector takes up to 30 characters from the package description or README, in that order. It lists the names of any root-level `AGENTS.md` and `CLAUDE.md` files in each checkout without copying their contents.
- After changing the original config, run `npx ghq-sector sync` from its directory. Use `apply` if new clones are needed. Review hooks and resource destinations before applying a shared config.

### Set up visually

Run `npx ghq-sector init` in an empty directory and choose to open the editor to add repositories, preview changes, and apply. Reopen it with `npx ghq-sector edit`.

![ghq-sector UI demo](../ghq-sector.gif)

## What it creates

- `workspaceRoot/.ghq-sector/index.json` (rebuildable local search catalog)
- `workspaceRoot/AGENTS.md` with the config location and instructions for working across checkouts
- `ghq-sector.config.json`
- category directories under `workspaceRoot`
- symlinks pointing to repositories managed by `ghq`
- optional agent skill symlinks under `workspaceRoot/.agents/skills/...` and `workspaceRoot/.claude/skills/...`
- copied resources declared in `resources`
- a generated VS Code `.code-workspace` file when enabled
- `.ghq-sector/agent-skills-report.json` and `.md` reports when agent skill sync is enabled

## Portable config behavior

`ghq-sector` treats the config file as portable and the generated workspace as machine-local:

- `ghqRoot` and `workspaceRoot` are saved in portable form when possible, such as `~/ghq`
- runtime commands resolve those paths on the current machine before cloning, syncing, previewing, or applying
- `ghqRoot` may be adapted to the current machine's detected `ghq root`
- symlinks and generated workspace files should be regenerated per machine with `gsec sync` or `gsec apply`

If you copy a workspace/config directory between macOS, Linux, or Windows environments, keep the config under version control and regenerate the local workspace instead of copying existing symlinks.

Default categories:

- `projects`
- `tools`
- `docs`

## Repository search

Find an experiment that used Hono, then inspect just the relevant checkout. Run these examples from the config directory, substituting your categories and repository paths. Shared tags or dependencies imply no relationship or permission to edit.

```bash
gsec index
gsec list --category experiments --dependency hono
gsec search cloudflare --language typescript --json
gsec context experiments/demo --json
gsec context --usage work --tag api --json
gsec search hono --limit 5
gsec grep 'new Hono(' --category experiments --dependency hono --limit 10
```

### Filters and results

- `list` follows config order. `search` ranks case-insensitive substring matches on names, tags, packages, technologies, descriptions, languages, paths, short README excerpts and other metadata. Results explain matches and prioritize exact repository names.
- Combine `--usage`, `--category`, `--tag`, `--language`, `--dependency` (including dev packages), `--technology` and `--has` on `list`, `search`, `context` or `grep`. All filters must match. Use `--has` with `agents-md`, `claude-md`, `readme`, `skills`, `ci` or a relative indexed file path. Add optional labels such as `"tags": ["oss", "cli"]` to any repo entry.
- `--usage work` and `--usage reference` only match explicit choices. Omit the filter to include unspecified repositories.
- `--limit N` accepts a positive integer across all repositories, in rank order for `search` and config order for `grep`. Both warn on stderr when truncated. Limited JSON grep also reports `truncated`. In that case `missing` covers only repositories visited before stopping.
- `context <repository>` accepts a workspace path, `provider/owner/name` or a unique short name. Inspect technology evidence, script names, instructions, indexed commit and current link status.
- `grep` needs ripgrep (`rg`) on PATH. It searches live files in configured ghq checkouts for a literal string, skips hidden files and directories such as `node_modules`, `dist` and `vendor`, and does not follow symlinks. Review matched lines before sharing.
- All catalog commands support `--config <file-or-directory>` and `--json`. List and search return arrays, grep returns `hits` and `missing`, and index reports counts and warnings.

### Refresh and privacy

Init creates an empty catalog if absent. Sync, apply and clone refresh it during link synchronization. Run `gsec index` or pass `--refresh` to list, search, context or grep after changing checkouts. Refresh compares config, HEAD, link state, file sizes and timestamps to reuse unchanged entries. Without a catalog or after config changes, queries build an in-memory view. Use `gsec index --rebuild` to replace a corrupt catalog.

Discovery covers Node dependency and script names, common Go, Rust and Python dependencies, and technology hints from config files. Child package discovery supports literal paths and single-star segments like `apps/*` in package.json workspaces and pnpm-workspace.yaml. Complex patterns such as `**` are unsupported. Metadata files over 1 MiB are not parsed.

Keep `.ghq-sector/index.json` local and out of version control. It excludes source bodies, script commands, dependency URLs and environment files. Private names, descriptions and short README excerpts can appear in it. Keep sensitive information out of descriptions and tags. Catalog commands do not execute project scripts or hooks.

## Commands

### `gsec init`

Create a config file and workspace directories. Existing JSON or YAML configs stop initialization even with `--yes`. Use `gsec discover --json` for new candidates or `gsec edit` to open the editor.

```bash
gsec init
gsec init --ghq-root ~/ghq --workspace-root ~/workspace/sector --yes
```

Options:

- `--ghq-root <path>`: set the `ghq` root directory
- `--workspace-root <path>`: set the workspace root
- `--yes`: skip prompts and use defaults

### `gsec context`

```bash
gsec context
gsec context --json --config ./ghq-sector.config.json
gsec context --query orders --query checkout --limit 3 --json
```

Without a repository argument, `context` returns a map in configuration order. JSON includes `workspaceRoot`, `ghqRoot` and `repos` with paths, descriptions, instruction filenames and configured roles. Both the map and individual details check the workspace path live, even with a cached catalog. No clones or hooks run. Only `--refresh` writes the catalog.

- `available` is true for `linked` and `worktree`. It is false for `missing-source`, `missing-link` and `unexpected-link`. An available path can still be reference-only or dirty. Check Git state separately.
- `--query` uses the same case-insensitive metadata substring ranking as `search`, including `sourceOfTruthFor` and `referenceReason`. Exact authoritative topics rank first. Repeat the option for alternatives. Each repo appears once at its best score. Ties retain config order. Cached metadata can be stale.
- Use `--limit` after filtering. If results are omitted, stderr warns and the JSON map includes `truncated: true`. Remove the limit to check other candidates. Neither option accepts a positional repository. Try another term or the full map if a required reference is absent.

### `gsec task`

```sh
gsec task create feature-auth --work frontend,backend --reference design-system
gsec task list
gsec task status feature-auth --json
gsec context --task feature-auth --usage work
gsec index --task feature-auth
gsec grep deliveryDate --task feature-auth
```

Run from the config directory. Task names start with an ASCII letter or digit and contain up to 64 letters, digits, hyphens or underscores. Pass `--config <path>` or `--json` as needed.

With `--work`, include only the listed work entries and optional `--reference` entries. Use comma-separated names, `category/name` or `provider/owner/name`. This leaves the config untouched. Unassigned entries can be selected. Ambiguous names, duplicates, promoting a reference to work, and reference-only selection are rejected. Omit both flags to use all configured roles as before.

- Mark at least one local repository as `work`. Each gets a new `task/<name>` branch from its current HEAD in a separate worktree. Uncommitted changes stay in the original checkout.
- A `reference` entry links to the existing checkout. Writes through it affect the original. Clone selected repositories first.
- Start the agent at the printed path, `<workspaceRoot>/.ghq-sector/tasks/<name>/`. This contains live edits. Never clear it as a cache.
- Inside a new task root or its worktrees, `gsec context`, `index`, `list`, `search`, `grep` and `gsec task status` infer the task. Conflicting task names fail. Shared reference links lead outside the task. Run queries from the task root.
- For older tasks or from the original config directory, run catalog commands there with `--task feature-auth`. Use `--config` if the config moved. Each task has a separate index. Grep reads live edits.
- `task status` reports branches, HEADs and dirty state. Queries stop on scope changes, replaced links or branch drift. Creation skips config hooks and resources.

#### Authoritative sources and reference reasons

Optionally set `sourceOfTruthFor` and `referenceReason` per repository in the config or editor. Here is one entry in `repos`.

```json
{
  "provider": "github.com",
  "owner": "example",
  "category": "apps",
  "name": "contracts",
  "usage": "reference",
  "sourceOfTruthFor": "Production receipts",
  "referenceReason": "Use the receipt contract for API and Web"
}
```

Read these fields with `gsec context`. They do not grant permissions or select repositories. Set `usage` separately.

#### Checking scope

Omit the name inside a task. Supply it from the config directory.

```sh
gsec task check
gsec task check --expect frontend,backend --json
gsec task check feature-auth --config ./ghq-sector.config.json
```

- Explicit `--work` entries must all change. Without selection no work entry is required to change by default. Override with `--expect` to require exactly the named work repositories and flag changes in other task worktrees.
- Changes are relative to each worktree’s creation HEAD, including committed differences, staged changes and non-ignored untracked files. References and original checkouts are compared to their initial Git state. Pre-existing edits are allowed. Creation and checking read dirty and untracked file contents to compute a digest stored in task metadata.
- Duplicate authoritative topics in scope (case-insensitive), unresolved conflicts, branch or link mismatches and missing snapshots cause a nonzero exit. Success exits zero. Use `task status` for tasks created before snapshots were supported.
- Other writers can trigger a finding. Reverted edits, repositories outside the task and changes invisible to Git are outside the check. Inspect listed files, review diffs and run repository tests separately. This command does not execute test scripts or verify implementation correctness.

#### Removing a task

Stop agents and development servers first. Run from the original config directory.

```bash
gsec task remove feature-auth        # preview
gsec task remove feature-auth --yes  # recheck and apply
```

- All worktrees must pass preflight. Inspect `git status --ignored` and move any files you need to keep. Edits, untracked or ignored files (including `node_modules`), locks, ongoing Git operations, submodules and index flags that hide changes block removal.
- Each task HEAD must be reachable from the current HEAD of its original clone. Squash merges may fail this check. `--yes` never bypasses checks.
- Git removes worktrees. Only the links to references are unlinked. Retained `task/<name>` branches prevent immediate name reuse. Remaining files including notes and metadata move to the printed path under `<workspaceRoot>/.ghq-sector/removed-tasks/`.
- Removal across repositories is not atomic. Prevent concurrent writes after preflight.

On partial failure, inspect `task list`, compare the task's `task.json` with `git worktree list` in each clone, and check untracked files, edits and unmerged commits before recovery. The CLI does not force overwrites or automatically roll back worktrees.

### `gsec sync`

Regenerate symlinks, copy configured resources, and regenerate the `.code-workspace` file from the current config.

```bash
gsec sync
```

Sync checks the entire repository/skill link plan before changing links. It refuses destinations outside `workspaceRoot`, parent symlinks within the workspace, duplicate or overlapping link destinations, and existing real files/directories (including empty directories). Errors identify the protected path and reason. Use an actual directory for `workspaceRoot`; resolve a root symlink to its canonical directory first.

A link already pointing to the configured source is safe to reuse, including a broken link whose source is currently missing. Other links can be replaced only when their current target matches the source recorded in `.ghq-sector/repo-links-manifest.json` or `agent-skills-manifest.json`. Unexpected links remain untouched. Sync retires repository links removed from the config and stale skill links when their recorded destination and actual target both match. Old path-only skill manifests leave stale entries for manual review. Move a conflicting entry or update the config, then rerun Sync/Apply. This protection applies to managed links and their metadata; configured resources and hooks retain their explicit copy/command behavior.

When a configured repo source is missing, the ownership manifest keeps the observed managed target of any existing link; it does not grant ownership to the missing desired source. Case behavior is probed inside the workspace's volume using a temporary directory that is immediately removed.

Sync acquires an exclusive `.ghq-sector-sync.lock` directory so managed repository/skill-link synchronization from CLI/editor operations cannot overlap. Resource copies, generated `.code-workspace` and `AGENTS.md` updates run outside this lease. A crashed operation may leave this lease; inspect it and ensure no sync is running before manually removing it. Managed link replacement and stale cleanup atomically move the old entry into a private `.ghq-sector-retired-*/entry` directory beside its original location, inspect the moved entry, and retain it as recovery data. These recovery directories are not automatically deleted. Review and remove them manually when no longer needed; do not recursively follow their symlinks or delete their targets. A retained relative symlink keeps its original text: restore it to its original parent directory before using it, since it may resolve differently inside the recovery directory.

If another application swaps in a real file/directory at the instant of a link update, Sync preserves the moved entry, stops, and reports its recovery path. It restores file access with an exclusive hardlink or directory access with a recovery symlink when the destination is still free; an entry newly created at the destination is left untouched. The lease coordinates ghq-sector managed-link synchronization, not arbitrary filesystem writers. Keep external writers from renaming workspace parent directories during Sync; this is not a cross-process transaction or a guarantee against a process replacing ancestor directories concurrently.

### `gsec apply`

Apply the full config state: ensure missing repositories exist in `ghq`, sync the workspace, and copy the config file into the workspace root.

```bash
gsec apply
```

Use this when you want the CLI equivalent of the editor's **Apply** action.

### `gsec clone`

Clone a repository with `ghq`, append it to the config, and sync the workspace.

```bash
gsec clone owner/repo
gsec clone repo --owner owner --category projects
gsec clone github.com/owner/repo --provider github.com
```

Accepted repository formats:

- `provider/owner/name`
- `owner/name`
- `name` with `--owner` or `defaults.owner`

Options:

- `--category <name>`: assign the repo to a category
- `--owner <name>`: override the owner for shorthand repo names
- `--provider <name>`: override the provider for shorthand repo names
- `--yes`: skip owner selection and use the active/default account when possible

### Configure with an AI agent

```sh
gsec discover --json
gsec context --json
gsec doctor --freshness --json
gsec update --dry-run --json
gsec task list --stale --days 30 --json
gsec task prune --dry-run --days 30 --json
```

Ask the agent to propose a minimal diff for the current goal. Keep existing entries, avoid copying generated metadata and confirm uncertain roles or authoritative sources.

- `discover` works before initialization. It inspects local Git checkouts at `provider/owner/name` below the ghq root or `--ghq-root <path>`. It skips hidden directories and symlinked paths. Add selected `suggestions[].repo` objects to `repos` after checking the category hint in `reason` and destination collisions in `conflict`. Discovery never edits config or assigns roles.
- `doctor --freshness` reports upstream differences, dirty state, catalog freshness, duplicate authority topics, older tasks, archives and suggested actions. Run plain doctor separately for environment checks. Local `current` means equal to the cached upstream. FETCH_HEAD age only approximates fetch activity. Use `--days` to change the default 30-day threshold or zero to include all tasks.
- `update` previews by default. Add `--fetch` to `doctor --freshness` or `update --dry-run` to contact origin and refresh eligible tracking refs. Check each result's `fetched` field.
- `gsec update --repo frontend --ff-only` fetches and advances only a clean, verified origin default branch tracking its namesake. Omitting `--repo` includes all configured clones, including shared references. Dirty, diverged, non-default and busy checkouts are skipped. Stop concurrent writes. Updates are per repository with no cross-repository rollback. Refresh metadata with `gsec index`.
- `task list --stale` uses task manifest, worktree directory, HEAD reflog and Git-visible edit timestamps. `task prune --dry-run` only reports candidates, blockers and retained archives. Merged means the source HEAD contains the task HEAD. Use individual `task remove` commands for removal.
- Tasks retain their creation order and selection when the config is reordered or unrelated entries are added. Restore moved or missing entries or supply the original configuration via `--config`.

### `gsec doctor`

Validate environment setup, config consistency, resource paths, and workspace health.
If GitHub authentication is unavailable, Doctor reports a warning and continues the local checks.

```bash
gsec doctor
```

Checks include:

- `ghq` and `gh` availability
- config validity and category consistency
- resource source and target paths
- code-workspace generation status
- symlink and source-path health for existing repos

### `gsec edit`

The editor is optional. On first use, including from `init`, enter `y` to download the matching `ghq-sector-ui` archive from registry.npmjs.org. The CLI verifies the archive before extracting it with `tar` and checks the cached files on each use. No package scripts run. Press Enter to skip and keep your configuration.

Each version is cached in `$XDG_CACHE_HOME/ghq-sector/ui/<version>` (default `~/.cache/ghq-sector/ui/<version>`). A valid cache works offline. Without a cached copy, run `gsec edit` in an interactive terminal first. Non-interactive commands never download the UI.

Start the local config editor UI. The editor is built with [visual-json](https://github.com/vercel-labs/visual-json).

```bash
gsec edit
gsec edit --config ./ghq-sector.config.json --no-open
gsec edit --host localhost --port 4173
```

Options:

- `--config <path>`: config file path or a directory containing the config
- `--host <host>`: host to bind the editor server to
- `--port <port>`: port to bind the editor server to
- `--no-open`: do not open a browser automatically

The editor binds only to `127.0.0.1`, `::1`, or `localhost`; other hosts (including `0.0.0.0`) are rejected. Open the exact address printed by the command. All API requests require that Host and the same Origin. A browser's same-origin fetch without Origin is accepted; explicit local clients without Origin must send `X-Ghq-Sector-Request: 1`. Cross-site requests are rejected, including reads. Responses also reject framing with CSP `frame-ancestors 'none'` and `X-Frame-Options: DENY`. This is a local editor, not an authenticated shared service.

Save, Preview, Apply, and draft repo proposals accept UTF-8 `application/json` with a 1 MiB body limit. Invalid JSON/config returns 400, oversized bodies 413, and other content types 415. Repo proposals accept `{config: currentDraft, repo: optionalRepo}` and return a draft without writing the config. During Save/Apply, competing API requests for that config return 409 busy; retry only after completion. An exclusive `<config-file>.editor-lock` lease protects editor instances across processes, including different ports; external CLI tools or manual file edits do not participate. After an abnormal exit, first confirm the recorded PID is no longer running, then remove only that stale lease file before retrying. The editor never removes an existing lease automatically.

An Apply failure returns fixed completed stage names and a failed stage, without underlying exception details. `configSaved` indicates whether Save completed; the failed stage may have made partial changes. Completed changes are not rolled back. Inspect the workspace and run Doctor before retrying hooks or Apply.

`GET /api/config` returns a configuration revision in the response and in `ETag`. Save and Apply require that revision in `If-Match`. A missing revision returns `428`; a stale revision returns `412` and the editor retains the draft. Save and Apply return the new revision after writing. Preview reports duplicate or overlapping configured destinations, and Apply checks the current filesystem and detected case behavior before saving.

## Config file

`gsec init` creates `ghq-sector.config.json`.

Typical fields:

- `ghqRoot`
- `workspaceRoot`
- `categories`
- `defaults`
- `repos`
- `resources`
- `hooks`
- `editor`
- `agentSkills`

### `agentSkills`

Enable repository-distributed agent skill syncing when you want `ghq-sector` to discover skills from fixed vendor paths inside each configured repo.

```json
{
  "agentSkills": {
    "enabled": true,
    "providers": ["agents", "claude"]
  }
}
```

Behavior:

- scans only `<repo>/.agents/skills/*/SKILL.md` and `<repo>/.claude/skills/*/SKILL.md`
- links selected skills into `workspaceRoot/.agents/skills/<skill>` and the `.claude` equivalent
- resolves duplicate `frontmatter.name` values deterministically by `repos` order in the config
- records skipped duplicates and parse/name warnings in `workspaceRoot/.ghq-sector/agent-skills-report.json` and `.md`
- preview in `gsec edit` stays read-only; actual links and reports are created only during apply/sync/clone

## Included skills

- `ghq-sector-cli` guides agents through workspace setup and updates with the CLI.
- `ghq-sector-manual-workspace` explains how to create the same layout with shell commands when the CLI is unavailable.

```bash
npx skills add https://github.com/ts-76/ghq-sector.git
```
