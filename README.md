# <img src="./docs/logo.svg" width="38" align="center" alt=""> ghq-sector

[![npm version](https://img.shields.io/npm/v/ghq-sector?logo=npm&label=npm)](https://www.npmjs.com/package/ghq-sector)
<a href="https://flatt.tech/oss/gmo/trampoline" target="_blank" rel="noopener noreferrer"><img src="https://flatt.tech/assets/images/badges/gmo-oss.svg" height="24px"/></a>

**Group projects by category and search across independent Git repositories.**

Where did you build that search box? [Search across your projects](#repository-search) with `gsec grep SearchBox` to find the component in a UI library and see how other apps use it.

English | [日本語](./docs/README.ja.md) · [Quick start](#quick-start)

https://github.com/user-attachments/assets/dd9949c4-c7e6-4b64-a12d-87dc1b51df6d

For AI coding agents, ghq-sector also builds a virtual monorepo. Link the order API, web app, and docs into one workspace. The generated root `AGENTS.md` tells the agent what each repository owns and where to find its instructions.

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

Each link points to an existing `ghq` checkout. Edits change the original files. Branches, commits, and pull requests stay separate. Share the JSON or YAML config to rebuild the same layout on another machine.

## Requirements

- Node.js 20.19.0 or later
- `ghq`
- `gh` for GitHub account-aware repo suggestions in the editor and shorthand owner flows

### Install with Nix

With `nix-command` and `flakes` enabled, try the CLI, open a temporary shell, or install it in your profile on Apple Silicon macOS or Linux (x86_64 and ARM64).

```sh
nix run github:ts-76/ghq-sector -- --help
nix shell github:ts-76/ghq-sector
nix profile add github:ts-76/ghq-sector
```

The flake provides `gsec` and `ghq-sector` from a pinned npm release. It supplies tar, gzip, Node.js, ghq, Git, ripgrep and GitHub CLI. Sign in with `gh auth login` for account-aware features. In another flake, use `packages.${system}.default`.

## Windows note

`ghq-sector` creates symlinks in the workspace. On Windows, creating symlinks may require either:

- an elevated shell (Run as Administrator), or
- Windows Developer Mode enabled

If `gsec sync` or `gsec apply` fails with `EPERM: operation not permitted, symlink ...`, rerun the command from an elevated shell or enable Developer Mode first.

## Quick start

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

`apply` clones missing repositories, creates links, and generates `AGENTS.md`. Check the links with `doctor`, then start your agent in the workspace root and try this prompt.

> Read the root AGENTS.md and each repository’s instructions. If we add deliveryDate to the order response, where will it affect the UI and public docs? List the files and tests for each repository before making any edits.

If your agent cannot follow a link, check whether it has access to the target checkout. Workspaces pointing to the same clone share uncommitted changes.

### Customize the agent’s context

- `sync`, `apply`, and `clone` refresh the root `AGENTS.md`. Keep team rules outside the `<!-- ghq-sector:start -->` and `<!-- ghq-sector:end -->` markers so they survive sync.
- Set `repos[].description` (up to 120 characters). Otherwise ghq-sector takes up to 30 characters from the package description or README, in that order. It lists the names of any root-level `AGENTS.md` and `CLAUDE.md` files in each checkout without copying their contents.
- After changing the original config, run `npx ghq-sector sync` from its directory. Use `apply` if new clones are needed. Review hooks and resource destinations before applying a shared config.

### Set up visually

Run `npx ghq-sector init` in an empty directory and choose to open the editor to add repositories, preview changes, and apply. On first use, confirm the optional UI download. Reopen it with `npx ghq-sector edit`.

![ghq-sector UI demo](./ghq-sector.gif)

The examples below use `gsec`, the shorthand installed by `npm install -g ghq-sector`. You can substitute `npx ghq-sector` or `bunx ghq-sector` throughout.

## What it creates

- `workspaceRoot/.ghq-sector/index.json` (rebuildable local search catalog)
- `workspaceRoot/AGENTS.md` with a repository map and instruction file names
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

## Included skills

This repository also includes reusable skills under `skills/` for AI agents and automation workflows.

| Skill | Purpose | When to use |
|---|---|---|
| `ghq-sector-cli` | Guides an agent through the normal `gsec` / `ghq-sector` command flow. | Use when you want to set up, edit, clone, sync, doctor, or apply a ghq-sector workspace through the CLI. |
| `ghq-sector-manual-workspace` | Explains how to build an equivalent categorized workspace manually without installing the CLI. | Use when an agent or user cannot install `ghq-sector` and needs mkdir/symlink/manual JSON instructions instead. |

### Install these skills

Add the skills from this repository with:

```bash
npx skills add https://github.com/ts-76/ghq-sector.git
```

Installed skills:

- `ghq-sector-cli`
- `ghq-sector-manual-workspace`

Use `ghq-sector-cli` when the agent can run the CLI. Use `ghq-sector-manual-workspace` when the agent cannot install or execute `ghq-sector` and must reproduce the workspace with plain shell operations.

## Repository search

Find an experiment that used Hono, then inspect just the relevant checkout. Run these examples from the config directory, substituting your categories and repository paths. Shared tags or dependencies imply no relationship or permission to edit.

```bash
gsec index
gsec list --category experiments --dependency hono
gsec search cloudflare --language typescript --json
gsec context experiments/demo --json
gsec grep 'new Hono(' --category experiments --dependency hono
```

### Filters and results

- `list` follows config order. `search` ranks case-insensitive substring matches on names, tags, packages, technologies, descriptions, languages, paths, short README excerpts and other metadata. Results explain matches and prioritize exact repository names.
- Combine `--category`, `--tag`, `--language`, `--dependency` (including dev packages), `--technology` and `--has` on `list`, `search` or `grep`. All filters must match. Use `--has` with `agents-md`, `claude-md`, `readme`, `skills`, `ci` or a relative indexed file path. Add optional labels such as `"tags": ["oss", "cli"]` to any repo entry.
- `context <repository>` accepts a workspace path, `provider/owner/name` or a unique short name. Inspect technology evidence, script names, instructions, last commit and link status at indexing time.
- `grep` needs ripgrep (`rg`) on PATH. It searches live files in configured ghq checkouts for a literal string, skips hidden files and directories such as `node_modules`, `dist` and `vendor`, and does not follow symlinks. Review matched lines before sharing.
- All catalog commands support `--config <file-or-directory>` and `--json`. List and search return arrays, grep returns `hits` and `missing`, and index reports counts and warnings.

### Refresh and privacy

Init creates an empty catalog if absent. Sync, apply and clone refresh it during link synchronization. Run `gsec index` or pass `--refresh` to list, search or grep after changing checkouts. Refresh compares config, HEAD, link state, file sizes and timestamps to reuse unchanged entries. Without a catalog or after config changes, queries build an in-memory view. Use `gsec index --rebuild` to replace a corrupt catalog.

Discovery covers Node dependency and script names, common Go, Rust and Python dependencies, and technology hints from config files. Child package discovery supports literal paths and single-star segments like `apps/*` in package.json workspaces and pnpm-workspace.yaml. Complex patterns such as `**` are unsupported. Metadata files over 1 MiB are not parsed.

Keep `.ghq-sector/index.json` local and out of version control. It excludes source bodies, script commands, dependency URLs and environment files. Private names, descriptions and short README excerpts can appear in it. Keep sensitive information out of descriptions and tags. Catalog commands do not execute project scripts or hooks.

## Commands

### `gsec init`

Create a config file, prepare the workspace root, create category directories, and optionally open the editor immediately.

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
```

Without a repository argument, print the generated portion of `AGENTS.md` without cloning, writing files, or running hooks. With `--json`, output contains `workspaceRoot`, `ghqRoot`, and a `repos` array in config order with `path`, `repository`, `description`, and `instructions`. The map includes configured repositories even before cloning. Use `gsec doctor` to verify actual links.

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

## Support

If you run into a problem or want to request a feature, open an issue on GitHub.

## License

MIT
