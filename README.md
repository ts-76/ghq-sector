# <img src="./docs/ghq-sector-promo-dark-en-wide.png" width="100%" alt="ghq-sector — Separate repos. One workspace. Group repos by purpose. Let your AI agent search and edit code across them.">

[![npm version](https://img.shields.io/npm/v/ghq-sector?logo=npm&label=npm)](https://www.npmjs.com/package/ghq-sector)
<a href="https://flatt.tech/oss/gmo/trampoline" target="_blank" rel="noopener noreferrer"><img src="https://flatt.tech/assets/images/badges/gmo-oss.svg" height="24px"/></a>

**Build a virtual monorepo for each AI coding task from independent Git repositories.**

[日本語](./docs/README.ja.md) · [Quick start](#quick-start) · [Reference](./docs/reference.md)

https://github.com/user-attachments/assets/dd9949c4-c7e6-4b64-a12d-87dc1b51df6d

## Quick start

For an order history change, edit the web app and API together while consulting the contract. ghq-sector puts a Git worktree for each edit target and a link to the contract in one folder. Each repository keeps its own history, tests and pull requests.

Use Node.js 20.19.0 or later, Git and [ghq](https://github.com/x-motemen/ghq). These examples require a version that lists `discover` in `npx ghq-sector --help`. On 1.8.0, start with a [config file](./docs/reference.md#set-up-with-a-config-file) or the editor.

### 1. Set up with your agent

Run this once in an empty config directory. If you already have a config, start with the prompt in that directory.

```bash
npx ghq-sector init --yes --workspace-root "$PWD/workspace"
```

Give your agent this prompt, substituting your repository names.

> I want to change order history. Edit web and api. The authoritative order specification lives in contracts. Run `npx ghq-sector discover --json` and propose a minimal diff to `ghq-sector.config.json`, preserving existing settings. Set `usage` to `work` for the edit targets and `reference` for contracts. Set its `sourceOfTruthFor` to “orders”. Ask about ambiguous matches.

After reviewing and saving the config, ask your agent to verify it.

> Run `npx ghq-sector context --json` and `npx ghq-sector doctor --freshness --json` to check the selection, roles and checkouts. Review hooks and copy destinations. If everything looks right, run `npx ghq-sector sync`.

### 2. Create a task workspace

```bash
npx ghq-sector task create orders --work web,api --reference contracts
```

Start your agent in the printed task directory. Each worktree starts on a new branch at the original HEAD without uncommitted changes. **References are writable shared links.** Links in the regular workspace also point to original checkouts.

> Read `npx ghq-sector context` and each repository’s instructions. Show the order timestamp in order history. Leave contracts untouched. Run each affected repository’s tests and `npx ghq-sector task check`, then summarize the changes.

`task check` detects missed edits and changes to references. Use repository tests and review to verify behavior.

## Maintenance and search

- **Add repositories** — Run `npx ghq-sector discover --json` again in the config directory for unconfigured candidates.
- **Preview updates** — `npx ghq-sector update --dry-run` uses local Git refs. Add `--fetch` to refresh them from the remote.
- **Search** — With ripgrep installed, `npx ghq-sector grep SearchBox` finds text occurrences. Use `npx ghq-sector search hono` to find repositories by metadata such as dependencies.
- **Use the editor** — Run `npx ghq-sector init` for a new setup or `npx ghq-sector edit` for an existing config. Confirm the optional UI download on first use.

[Install with Nix](./docs/reference.md#install-with-nix) · [Windows symlinks](./docs/reference.md#windows-note)

[Commands](./docs/reference.md#commands) · [Configuration](./docs/reference.md#config-file) · [Skills](./docs/reference.md#included-skills) · [Issues](https://github.com/ts-76/ghq-sector/issues) · [MIT license](./LICENSE)
