import path from "node:path";
import { loadConfig } from "../config/load-config.js";
import { resolveConfigForCurrentMachine } from "../config/machine-paths.js";
import { catalogFreshness } from "../catalog/store.js";
import { checkedSource } from "../catalog/availability.js";
import { selectRepository } from "../catalog/query.js";
import { mapRepositories } from "../catalog/map-repositories.js";
import { git } from "../workspace/task-git.js";
import {
  statIfPresent,
  withWorkspaceSyncLease,
} from "../workspace/safe-links.js";
import { inspectOldTasks, verifyCheckout } from "../workspace/tasks.js";

interface Options {
  config?: string;
  repo?: string;
  fetch?: boolean;
  ffOnly?: boolean;
  dryRun?: boolean;
  json?: boolean;
  days?: number | string;
}
async function localState(dir: string) {
  const branch = await git(dir, "branch", "--show-current");
  const head = await git(dir, "rev-parse", "--verify", "HEAD");
  const tracking = branch
    ? await git(
        dir,
        "for-each-ref",
        "--format=%(upstream)",
        "refs/heads/" + branch,
      )
    : "";
  const remoteHead = await git(
    dir,
    "for-each-ref",
    "--format=%(symref)",
    "refs/remotes/origin/HEAD",
  );
  const dirty = !!(await git(
    dir,
    "status",
    "--porcelain=v1",
    "--untracked-files=normal",
    "--ignore-submodules=none",
  ));
  const admin = await git(dir, "rev-parse", "--absolute-git-dir");
  const lastFetch = (await statIfPresent(path.join(admin, "FETCH_HEAD")))
    ?.mtime;
  let busy = false;
  for (const marker of [
    "MERGE_HEAD",
    "CHERRY_PICK_HEAD",
    "REVERT_HEAD",
    "BISECT_START",
    "rebase-merge",
    "rebase-apply",
    "sequencer",
    "index.lock",
  ]) {
    if (await statIfPresent(path.join(admin, marker))) busy = true;
  }
  return {
    branch,
    head,
    tracking,
    remoteHead,
    dirty,
    busy,
    lastFetch: lastFetch?.toISOString() ?? null,
    fetchAgeDays: lastFetch
      ? Math.floor((Date.now() - lastFetch.getTime()) / 86400000)
      : null,
  };
}
async function inspect(
  dir: string,
  mode: "doctor" | "update",
  options: Options,
) {
  await verifyCheckout(dir);
  const before = await localState(dir);
  const { branch, tracking } = before;
  let defaultRef = before.remoteHead;
  let fetched = false;
  const remotePrefix = "refs/remotes/origin/";
  const requestFetch = options.fetch || options.ffOnly;
  const canFetch =
    tracking === remotePrefix + branch &&
    !!branch &&
    !branch.startsWith("task/");
  if (
    requestFetch &&
    canFetch &&
    (mode === "doctor" || (!before.dirty && !before.busy))
  ) {
    const sym = await git(dir, "ls-remote", "--symref", "origin", "HEAD");
    const match = /^ref: refs\/heads\/(.+)\tHEAD$/m.exec(sym);
    defaultRef = match ? remotePrefix + match[1] : "";
    if (mode === "doctor" || tracking === defaultRef) {
      // Only update the matching remote-tracking ref, never arbitrary configured refspecs.
      await git(
        dir,
        "fetch",
        "--no-tags",
        "--no-prune",
        "--no-recurse-submodules",
        "--refmap=",
        "origin",
        "refs/heads/" + branch + ":" + tracking,
      );
      fetched = true;
    }
  }
  const now = fetched ? await localState(dir) : before;
  const base = { ...now, remoteHead: defaultRef, fetched };
  if (!branch) return { ...base, state: "detached" };
  if (!tracking) return { ...base, state: "no-upstream" };
  if (!tracking.startsWith("refs/remotes/"))
    return { ...base, state: "local-upstream" };
  const target = await git(
    dir,
    "rev-parse",
    "--verify",
    tracking + "^{commit}",
  );
  const [ahead, behind] = (
    await git(
      dir,
      "rev-list",
      "--left-right",
      "--count",
      now.head + "..." + target,
    )
  )
    .split(/\s+/)
    .map(Number);
  const result = { ...base, ahead, behind, target };
  if (
    now.head !== before.head ||
    now.branch !== branch ||
    now.tracking !== tracking
  )
    return { ...result, state: "checkout-changed" };
  if (mode === "update") {
    if (now.dirty) return { ...result, state: "dirty" };
    if (now.busy) return { ...result, state: "in-progress" };
    if (!canFetch || tracking !== defaultRef)
      return { ...result, state: "not-confirmed-default" };
  }
  if (ahead && behind) return { ...result, state: "diverged" };
  if (ahead) return { ...result, state: "ahead" };
  if (!behind) return { ...result, state: "current" };
  if (mode === "doctor") return { ...result, state: "behind" };
  if (!options.ffOnly) return { ...result, state: "would-update" };
  const latest = await localState(dir);
  if (
    !fetched ||
    latest.dirty ||
    latest.busy ||
    latest.head !== now.head ||
    latest.branch !== branch ||
    latest.tracking !== tracking
  )
    return { ...result, state: "checkout-changed" };
  await git(
    dir,
    "-c",
    "branch." + branch + ".mergeOptions=",
    "-c",
    "merge.autostash=false",
    "-c",
    "submodule.recurse=false",
    "merge",
    "--ff-only",
    "--no-autostash",
    "--no-overwrite-ignore",
    target,
  );
  if ((await git(dir, "rev-parse", "HEAD")) !== target)
    throw new Error("HEAD did not advance to expected target");
  return {
    ...result,
    state: "updated",
    previousHead: now.head,
    head: target,
    behind: 0,
  };
}
export async function maintenance(mode: "doctor" | "update", options: Options) {
  for (const flag of [options.ffOnly, options.fetch, options.dryRun]) {
    if (flag !== undefined && typeof flag !== "boolean")
      throw new Error(
        "Pass --ff-only, --fetch and --dry-run once without values",
      );
  }
  if (options.dryRun && options.ffOnly)
    throw new Error("Choose --dry-run or --ff-only");
  const days = Number(options.days ?? 30);
  if (!Number.isSafeInteger(days) || days < 0)
    throw new Error("--days must be a non-negative integer");
  const config = await resolveConfigForCurrentMachine(
    (await loadConfig(options.config)).config,
  );
  const candidates = config.repos.map((r) => ({
    id: [r.provider, r.owner, r.name].join("/"),
    name: r.name,
    path: r.category + "/" + r.name,
    repo: r,
  }));
  const selected =
    options.repo === undefined
      ? config.repos
      : [selectRepository(candidates, options.repo).repo];
  const seen = new Set<string>();
  const scan = () =>
    mapRepositories(selected, async (repo) => {
      const id = [repo.provider, repo.owner, repo.name].join("/");
      try {
        const dir = await checkedSource(config, repo);
        if (!dir) return { id, state: "missing" };
        const key = path.resolve(dir).normalize("NFD").toLowerCase();
        if (seen.has(key)) return { id, state: "duplicate" };
        seen.add(key);
        const state = await inspect(dir, mode, options);
        return {
          id,
          ...state,
          fetchStale:
            state.fetchAgeDays === null ? null : state.fetchAgeDays >= days,
        };
      } catch {
        return {
          id,
          state: "error",
          reason: "Check Git checkout, upstream and remote access",
        };
      }
    });
  const repos = options.ffOnly
    ? await withWorkspaceSyncLease(config.workspaceRoot, scan)
    : await scan();
  const topics = new Map<string, string[]>();
  for (const repo of config.repos) {
    const topic = repo.sourceOfTruthFor?.trim().toLowerCase();
    if (topic)
      topics.set(topic, [
        ...(topics.get(topic) ?? []),
        repo.category + "/" + repo.name,
      ]);
  }
  const conflictingTopics = Array.from(topics, ([topic, paths]) => ({
    topic,
    paths,
  })).filter((t) => t.paths.length > 1);
  const health =
    mode === "doctor"
      ? {
          conflictingTopics,
          catalog: await catalogFreshness(config).catch(() => ({
            state: "unavailable",
            updated: null,
          })),
          ...(await inspectOldTasks(config, days)),
        }
      : null;
  if (repos.some((r) => r.state === "error")) process.exitCode = 1;
  const actions: string[] = [];
  if (health && health.catalog.state !== "current")
    actions.push(
      health.catalog.state === "unavailable"
        ? "Inspect index and paths before gsec index --rebuild"
        : "gsec index",
    );
  if (health?.conflictingTopics.length)
    actions.push(
      "Review duplicate sourceOfTruthFor entries: " +
        health.conflictingTopics.map((t) => t.paths.join(", ")).join(" / "),
    );
  if (repos.some((r) => r.state === "updated")) actions.push("gsec index");
  if (repos.some((r) => r.state === "missing"))
    actions.push("Review missing checkouts before gsec apply");
  if (health?.tasks.length)
    actions.push("gsec task prune --dry-run --days " + days);
  if (
    repos.some((r) => "fetchStale" in r && r.fetchStale !== false && !r.fetched)
  )
    actions.push(
      "Review upstream and consider gsec doctor --freshness --fetch",
    );
  if (repos.some((r) => r.state === "behind"))
    actions.push("gsec update --dry-run");
  if (health?.catalog.state === "unavailable") process.exitCode = 1;
  const result = {
    mode,
    actions,
    dryRun: mode === "update" && !options.ffOnly,
    repos,
    ...health,
  };
  const lines = repos.map((r) =>
    [
      r.id,
      r.state,
      "branch" in r ? r.branch : "",
      "ahead" in r ? "ahead " + r.ahead + " behind " + r.behind : "",
      "dirty" in r && r.dirty ? "dirty" : "",
      "lastFetch" in r ? "FETCH_HEAD " + (r.lastFetch ?? "unknown") : "",
      "fetched" in r && r.fetched ? "fetched" : "local",
      "fetchStale" in r && r.fetchStale ? "old FETCH_HEAD" : "",
      "reason" in r ? r.reason : "",
    ]
      .filter(Boolean)
      .join("  "),
  );
  if (health)
    lines.push(
      "Catalog: " +
        health.catalog.state +
        " (" +
        health.catalog.updated +
        " to refresh)",
      "Older tasks: " + health.tasks.map((t) => t.name).join(", "),
    );
  lines.push(...actions.map((a) => "Next: " + a));
  console.log(
    options.json ? JSON.stringify(result, null, 2) : lines.join("\n"),
  );
}
