# Release PRs and npm staging

Release Please replaces semantic-release. Ordinary main commits maintain a
version/changelog release PR only after the main commit passes verification.
The bootstrap SHA uses the source commit recorded in npm provenance for the
last published baseline. Release Please uses that commit as the cutoff for
the next changelog. With tagless publication, advance the cutoff to the last
published source commit before the next release so already-published changes
appear only in their own release.

The normal flow runs `verify` and `release-pr` without OIDC permission. Merging a
release PR updates the version and changelog. GitHub tag and release creation
remain disabled. A separate manual dispatch uses the existing ghq-sector npm
Trusted Publisher to stage the package for owner approval.

## Verification and review

The existing `release.yml` filename is retained. All jobs are restricted to main.
The Release Please job depends on successful full verification and separately
audits its installed tooling. Official `release-please@17.11.2` and its execution
dependencies are locked in the root pnpm/npm locks. The distribution Action is
avoided because its bundled lock contains affected dependencies.

Release PR creation uses the existing GITHUB_TOKEN with the existing contents,
issues and pull request permissions. GitHub does not automatically run PR
workflows for PRs created with this token. Before reviewing or merging such a PR,
dispatch **CI** and **Security** on its branch and inspect their final results.
No personal token is added to trigger CI. `release-control.mjs release` rejects
execution before constructing a GitHub client, including on main in Actions;
the former tag/release helper remains disabled.

## Local acceptance

Use Node 24 and Vite+ with pnpm. Keep Bun 1.4.5 for the Socket scanner and tarball creation. The pnpm workspace enforces a three-day minimum release age and disables install scripts. Scan the locked packages before running builds.

```sh
vp install --frozen-lockfile
vp run scan:lock
vp run check
vp run typecheck
vp -C ui run typecheck
vp run test
vp run build
vp run audit
vp run pack:check
```

Run `vp fmt` to apply formatting locally.

`vp run audit` checks the pnpm workspace (including the UI) and root npm lockfile at the
moderate threshold, including the release tooling. It checks the separate npm
publisher lockfile at the low threshold. The publisher lock records npm's
`libnpmpublish` and its complete installed tree. CI also checks that tree and
exercises the staging request against a local fixture. The stage job requires a
complete audit with zero findings before any submission, then retains the raw audit.

`pack:check` uses `bun pm pack --ignore-scripts` into a temporary directory. It
checks the actual tarball manifest/version, both CLI bin aliases, the built CLI,
and LICENSE. Both this check and npm staging reject duplicate archive paths.
The two CLI aliases must share a single `dist/cli/main.mjs` entry.
The package check verifies that UI assets are absent from the CLI and that
the separate UI archive matches the CLI's integrity and file hashes. It then
removes the temporary CLI tarball. It removes npm
and OIDC credentials from the packaging subprocess environment and never calls
a publish command. CI runs it with `--consumer` on the minimum supported Node.js
version to install the tarball offline with strict engine checks and start the CLI. The CLI bundles its runtime dependencies and their license notices.

## Stage a release

1. Check CI and Security on the exact release PR head, then merge the release PR.
   Record the resulting `main` SHA and the version in the release manifest.
2. Enable the repository variable `GHQ_SECTOR_STAGING_ENABLED` for the release.
   Dispatch `release.yml` on `main` with `prepare_npm_stage=true` and the exact
   `expected_sha` and `expected_version`.
3. Inspect both tarballs and `evidence.json` from the successful `verify` job.
   The UI is a separate, owner-managed npm release. Confirm ownership of
   `ghq-sector-ui` and approval for this version. Compare the UI archive's
   SHA-512 with `uiIntegrity`. From the downloaded artifact directory publish
   the exact archive with `npm publish ./ghq-sector-ui-<version>.tgz --ignore-scripts --access public --registry=https://registry.npmjs.org/`.
   Do not repack it or publish the private UI development project.
   If already published, verify the existing integrity before proceeding.
   The CLI stage checks that npm serves the matching integrity for this version.
   Approve the protected `npm-stage` environment to allow OIDC. The stage job
   checks current `main`, the version, and the SHA-256 output of the verify job.
   It signs provenance and submits the exact bytes from the same run attempt.
4. Compare the submitted package and receipt before approving the stage on
   npm with the maintainer's 2FA. Verify the public tarball integrity,
   provenance source commit, and a fresh consumer install. Set
   `GHQ_SECTOR_STAGING_ENABLED` back to `false` after the stage run.
5. Once the npm version and provenance match the merged release PR, open a PR
   updating `bootstrap-sha` in `release-please-config.json` to the full SHA from
   npm provenance. [Update the Nix package](#update-the-nix-package) in the same PR.
   Run `node scripts/check-release-baseline.mjs` from the repo
   root with Node 24.22.3 to verify the change. After the baseline PR is merged,
   remove the release PR's `autorelease: pending` label so Release Please can
   build the next release PR.

If the upload outcome is unknown, inspect the npm Staged Packages tab before
retrying. After correcting a known failure, rerun preparation and staging
together for the same source and version.

## Update the Nix package

After npm approval, replace `<version>` with the verified public version and run from the repository root:

```sh
npm install --prefix nix --package-lock-only --save-exact --ignore-scripts --no-fund --registry=https://registry.npmjs.org "ghq-sector@<version>"
git diff -- nix/
nix flake check --no-update-lock-file --all-systems --no-build
nix flake check --no-update-lock-file -L
nix run . -- --help
```

Commit both npm files under `nix/`. Review the registry URLs, integrity hashes and runtime dependency changes. The flake unpacks JavaScript packages without running install scripts. Revisit packaging if a release adds native modules or requires lifecycle scripts. Update `flake.lock` separately with `nix flake update nixpkgs` and repeat the Nix checks.

## Published baseline check

The **Release baseline** workflow checks `main` daily and can be dispatched
manually on `main`. It compares `bootstrap-sha` with the source commit in npm
provenance for the public `ghq-sector@latest` version. It also compares the Nix lock entry with the published version and tarball integrity. An open release PR or a
staged release awaiting npm approval does not affect the check. If the check
reports a mismatch, confirm the expected SHA against the published provenance
and follow step 5 above. Registry or provenance errors are also reported by the
workflow. The registry lookup runs independently of PR CI and staging. The
ordinary test suite covers matching and stale baselines with offline fixtures.

The [1.4.0 staging record](npm-stage-1.4.0.md) preserves the previous release's
artifact and risk decision. The current workflow requires a clean publisher
audit for every stage.

References: [npm staged publishing](https://docs.npmjs.com/staged-publishing/),
[trusted publishers](https://docs.npmjs.com/trusted-publishers/), and
[libnpmpublish](https://github.com/npm/cli/tree/latest/workspaces/libnpmpublish).
