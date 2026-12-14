# <img src="./docs/logo.svg" width="38" align="center" alt=""> ghq-sector

[![npm version](https://img.shields.io/npm/v/ghq-sector?logo=npm&label=npm)](https://www.npmjs.com/package/ghq-sector)
<a href="https://flatt.tech/oss/gmo/trampoline" target="_blank" rel="noopener noreferrer"><img src="https://flatt.tech/assets/images/badges/gmo-oss.svg" height="24px"/></a>

**Group projects by category and search across independent Git repositories.**

[日本語](./docs/README.ja.md) · [Quick start](#quick-start) · [Reference](./docs/reference.md)

https://github.com/user-attachments/assets/dd9949c4-c7e6-4b64-a12d-87dc1b51df6d

## Quick start

With Node.js 20.19.0 or later and [ghq](https://github.com/x-motemen/ghq) installed, run this in an empty directory. You can also [install with Nix](./docs/reference.md#install-with-nix).

```bash
npx ghq-sector init
```

1. Enter `y` to open the editor. On first use, confirm the download of the optional `ghq-sector-ui` package.
2. Add repositories for your apps, shared libraries, or experiments and choose their categories.
3. Check the links in the preview, then select **Apply** to create the workspace.

Editing through a workspace link changes the original checkout. Branches, commits, and pull requests stay separate.

[Set up with a config file](./docs/reference.md#set-up-with-a-config-file) · [Windows symlinks](./docs/reference.md#windows-note)

## Repository search

Where did you build that search box? Run this from the config directory with ripgrep (`rg`) installed.

```bash
npx ghq-sector grep SearchBox
```

This finds the component in your UI library and shows where other apps use it.

To [find repositories by metadata](./docs/reference.md#repository-search), try `npx ghq-sector search hono`. It matches names, dependencies, and other catalog entries.

## Work with AI agents

The generated `AGENTS.md` points to the config and explains how to work across checkouts. Run `gsec context` (or `npx ghq-sector context`) from the config directory for repository roles and instruction files. Start your agent there and try this prompt.

> Find how the shop uses SearchBox and outline how to add it to the notes app.

[Commands](./docs/reference.md#commands) · [Configuration](./docs/reference.md#config-file) · [Skills](./docs/reference.md#included-skills) · [Issues](https://github.com/ts-76/ghq-sector/issues) · [MIT license](./LICENSE)
