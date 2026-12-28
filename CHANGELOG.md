# Changelog

## [1.10.1](https://github.com/ts-76/ghq-sector/compare/v1.10.0...v1.10.1) (2026-12-28)


### Bug Fixes

* **catalog:** accept the workspace root without a warning ([#98](https://github.com/ts-76/ghq-sector/issues/98)) ([eb0ace2](https://github.com/ts-76/ghq-sector/commit/eb0ace2995687171bf8df1ee763996acecdbf344))

## [1.10.0](https://github.com/ts-76/ghq-sector/compare/v1.9.0...v1.10.0) (2026-12-14)


### Features

* show live checkout availability and rank focused context queries ([#93](https://github.com/ts-76/ghq-sector/issues/93)) ([e0dbffd](https://github.com/ts-76/ghq-sector/commit/e0dbffda71c389c1f59baf5da57a0e6741b789fe))

## [1.9.0](https://github.com/ts-76/ghq-sector/compare/v1.8.0...v1.9.0) (2026-12-14)


### Features

* scope agent tasks, verify edits and maintain ghq workspaces ([#90](https://github.com/ts-76/ghq-sector/issues/90)) ([c1a507a](https://github.com/ts-76/ghq-sector/commit/c1a507a0346019d910a67a3ddbcab5463dacaee0))

## [1.8.0](https://github.com/ts-76/ghq-sector/compare/v1.7.1...v1.8.0) (2026-12-14)


### Features

* scope agent queries by repository role and manage task worktrees ([#87](https://github.com/ts-76/ghq-sector/issues/87)) ([622b635](https://github.com/ts-76/ghq-sector/commit/622b635f3306ef44aac0f669f849413ec298e8de))

## [1.7.1](https://github.com/ts-76/ghq-sector/compare/v1.7.0...v1.7.1) (2026-12-14)


### Bug Fixes

* package the shared CLI entry only once ([#79](https://github.com/ts-76/ghq-sector/issues/79)) ([e13a8b3](https://github.com/ts-76/ghq-sector/commit/e13a8b390b4635a7e3b6d9db8998f05e2ba1169d))


### Performance Improvements

* bundle the CLI, parallelize repository scans and simplify agent context ([#81](https://github.com/ts-76/ghq-sector/issues/81)) ([e692725](https://github.com/ts-76/ghq-sector/commit/e69272551c8a0544fa8858f78576bb82a1870825))

## [1.7.0](https://www.npmjs.com/package/ghq-sector/v/1.7.0) (2026-12-14)


### Features

* The CLI now ships without the editor assets. On first use, `gsec edit` and the editor prompt in `gsec init` ask before downloading the matching `ghq-sector-ui` package. The editor requires `tar` for extraction and works offline once cached. ([#76](https://github.com/ts-76/ghq-sector/pull/76)) ([611d593](https://github.com/ts-76/ghq-sector/commit/611d593a44bee57c7b9b0fcd944997560ca81696))

## [1.6.0](https://www.npmjs.com/package/ghq-sector/v/1.6.0) (2026-12-13)


### Features

* Discover independent repositories with `gsec index`, `gsec list`, and `gsec search`. Inspect a single checkout with `gsec context <repository>` or search live files with `gsec grep` (requires ripgrep). Keep the generated `.ghq-sector/index.json` local. ([#70](https://github.com/ts-76/ghq-sector/pull/70)) ([07a7b1e](https://github.com/ts-76/ghq-sector/commit/07a7b1e67140cce79867d7db02ae4fc4238fe100)), refs [#69](https://github.com/ts-76/ghq-sector/issues/69)

## [1.5.0](https://www.npmjs.com/package/ghq-sector/v/1.5.0) (2026-12-12)


### Features

* Add `gsec context` and `gsec context --json` to inspect a virtual monorepo without syncing. The generated `AGENTS.md` now lists repository roles, paths, and instruction files. ([#66](https://github.com/ts-76/ghq-sector/pull/66)) ([2db3fa6](https://github.com/ts-76/ghq-sector/commit/2db3fa6df4e11fac2c669b0dbdc81dd2effd2f46))

## [1.4.2](https://www.npmjs.com/package/ghq-sector/v/1.4.2) (2026-12-07)


### Bug Fixes

* derive apply file-change flags from the failed stage ([#61](https://github.com/ts-76/ghq-sector/issues/61)) ([38fc0e1](https://github.com/ts-76/ghq-sector/commit/38fc0e1b3c11e94fa06868d8556ec21da53eece2))
* treat only ENOENT as a missing filesystem entry ([#60](https://github.com/ts-76/ghq-sector/issues/60)) ([0d79ed9](https://github.com/ts-76/ghq-sector/commit/0d79ed960b541fbe1e7eb856f68ec5bd4c019f50))

## [1.4.1](https://github.com/ts-76/ghq-sector/compare/v1.4.0...v1.4.1) (2026-11-21)


### Bug Fixes

* harden workspace sync and local editor updates ([2891971](https://github.com/ts-76/ghq-sector/commit/289197117c20b89d08c4d1a721b8f88044fa6de6))

## [1.4.0](https://github.com/ts-76/ghq-sector/compare/v1.3.0...v1.4.0) (2026-10-03)


### Features

* **ui:** show JSON diffs and truthful save and apply states ([#47](https://github.com/ts-76/ghq-sector/issues/47)) ([3b885d3](https://github.com/ts-76/ghq-sector/commit/3b885d309dfb2a1162f832a6b8926a9506b5a72a))


### Bug Fixes

* preserve existing workspace and skill destinations ([#44](https://github.com/ts-76/ghq-sector/issues/44)) ([d657654](https://github.com/ts-76/ghq-sector/commit/d65765479add012f88e82c1a07c83e33ed6a7b94))
* protect local editor request and update boundaries ([#45](https://github.com/ts-76/ghq-sector/issues/45)) ([b500c2d](https://github.com/ts-76/ghq-sector/commit/b500c2d47194c0f8177d2ddb944d91d4081c78b8))
* refresh dependencies and pause automatic publication ([#39](https://github.com/ts-76/ghq-sector/issues/39)) ([499f1b7](https://github.com/ts-76/ghq-sector/commit/499f1b741ac42b635e084c7b5a0620f7beb0600c))
* **ui:** preserve JSON drafts across editor actions ([#46](https://github.com/ts-76/ghq-sector/issues/46)) ([b3c9291](https://github.com/ts-76/ghq-sector/commit/b3c9291dd0191ccbe5a4343ca17017995e49831f))

## [0.1.4](https://github.com/ts-76/ghq-sector/compare/ghq-sector-0.1.3...ghq-sector-0.1.4) (2026-04-11)


### Bug Fixes

* **ci:** opt into Node 24 actions runtime and CodeQL v4 ([747d7eb](https://github.com/ts-76/ghq-sector/commit/747d7eb6b020e4eb0368091fa55322e92dbe91f5))
* **ci:** run required checks on release PRs ([#6](https://github.com/ts-76/ghq-sector/issues/6)) ([43ae0c7](https://github.com/ts-76/ghq-sector/commit/43ae0c74a78b8d0170e3faf0f255743947690eeb))
* **ci:** upgrade workflow actions for Node 24 ([70910cd](https://github.com/ts-76/ghq-sector/commit/70910cd811a0e68816bda9ef78d69d85973bfcef))

## [0.1.3](https://github.com/ts-76/ghq-sector/compare/ghq-sector-0.1.2...ghq-sector-0.1.3) (2026-04-11)


### Bug Fixes

* **ci:** allow manual PR verification runs ([0777387](https://github.com/ts-76/ghq-sector/commit/0777387026c4df325c34ead10533edc5ead14eea))
* **ci:** allow manual release workflow runs ([3c06cf3](https://github.com/ts-76/ghq-sector/commit/3c06cf3297109b980db0d7d0f86bd3e3081856f6))

## [0.1.2](https://github.com/ts-76/ghq-sector/compare/ghq-sector-0.1.1...ghq-sector-0.1.2) (2026-04-11)


### Bug Fixes

* **ci:** upgrade npm before release publish ([0eca215](https://github.com/ts-76/ghq-sector/commit/0eca21548d68ca6b76ce4d4b788a936e9b9d7e9e))
* **ci:** use Node 24 for npm trusted publishing ([2dd0b7a](https://github.com/ts-76/ghq-sector/commit/2dd0b7a0e2d86c8356b6d3a5b48789b01687d1a7))

## [0.1.1](https://github.com/ts-76/ghq-sector/compare/0.1.0...0.1.1) (2026-04-11)


### Features

* add CI/CD, linting, security scanning, release-please, and README rewrite ([a17101a](https://github.com/ts-76/ghq-sector/commit/a17101a682a95d97f21033cd91b7ff65cd92d77b))
* initialize ghq-sector standalone package ([f3b4959](https://github.com/ts-76/ghq-sector/commit/f3b4959e23a9cac7628151db42f442d882313bb2))
