import { resolveTaskContext } from "./task-context.js";
import { parseSelection } from "../workspace/task-selection.js";
import { loadConfig } from "../config/load-config.js";
import { resolveConfigForCurrentMachine } from "../config/machine-paths.js";
import {
  checkTask,
  createTask,
  listTasks,
  inspectOldTasks,
  removeTask,
  taskStatus,
} from "../workspace/tasks.js";

export async function runTask(
  action: string,
  name: string | undefined,
  options: {
    config?: string;
    json?: boolean;
    yes?: boolean;
    stale?: boolean;
    days?: string | number;
    dryRun?: boolean;
    expect?: string | string[];
    work?: string | string[];
    reference?: string | string[];
  },
) {
  const print = (data: unknown, lines: string[]) =>
    console.log(
      options.json ? JSON.stringify(data, null, 2) : lines.join("\n"),
    );
  const review = action === "prune" || (action === "list" && options.stale);
  if (
    (options.stale && action !== "list") ||
    (options.days !== undefined && !review) ||
    (options.dryRun && action !== "prune") ||
    (review && name !== undefined)
  )
    throw new Error(
      "Use task list --stale or task prune --dry-run [--days 30]",
    );
  if (options.yes && action !== "remove")
    throw new Error("--yes is only for task remove");
  const selection = parseSelection(options);
  if (selection && action !== "create")
    throw new Error("--work and --reference are only for task create");
  if (options.expect !== undefined && action !== "check")
    throw new Error("--expect is only for task check");
  if (action === "status" || action === "check") {
    const { base, task: current } = await resolveTaskContext(
      options.config,
      name,
    );
    if (!current) throw new Error("Specify a task name");
    if (action === "check") {
      const result = await checkTask(
        base,
        current,
        parseSelection({ work: options.expect })?.work,
      );
      if (!result.ok) process.exitCode = 1;
      return print(result, [
        result.ok
          ? "Task check passed: " + current
          : "Task check failed: " + current,
        ...result.repos
          .filter((r) => r.usage === "work")
          .map(
            (r) =>
              r.path +
              ": " +
              (r.files.map((f) => JSON.stringify(f)).join(", ") ||
                "no changes"),
          ),
        ...result.issues,
      ]);
    }
    const task = await taskStatus(base, current);
    return print(task, [
      task.workspaceRoot,
      ...task.repos.map((r) =>
        [
          r.path,
          r.usage,
          r.branch ?? "detached",
          r.head.slice(0, 10),
          r.dirty ? "dirty" : "clean",
        ].join("  "),
      ),
    ]);
  }
  const loaded = await loadConfig(options.config);
  const config = await resolveConfigForCurrentMachine(loaded.config);
  if (review) {
    const report = await inspectOldTasks(config, Number(options.days ?? 30));
    if (action === "list")
      return print(
        report.tasks,
        report.tasks.map(
          (t) =>
            t.name +
            "  " +
            (t.ageDays ?? "?") +
            "d  " +
            (t.blocked ?? "removable"),
        ),
      );
    return print({ ...report, dryRun: true }, [
      "Preview only. No tasks or archives deleted.",
      ...report.tasks.map(
        (t) =>
          t.name +
          ": " +
          (t.blocked ?? "review with gsec task remove " + t.name),
      ),
      ...report.archives.map((a) => "Retained archive: " + a.path),
    ]);
  }
  if (action === "remove" && name) {
    const result = await removeTask(config, name, options.yes === true);
    return print(result, [
      (result.removed ? "Removed: " : "Preview: ") + result.workspaceRoot,
      ...result.worktrees.map((p) => "Worktree: " + p),
      ...result.links.map((p) => "Unlink only: " + p),
      "Keep branch: " + result.branch,
      result.archive
        ? "Remaining files saved at: " + result.archive
        : "Remaining files will be archived. Run gsec task remove " +
          name +
          " --yes to apply.",
    ]);
  }
  if (action === "list" && name === undefined) {
    const items = await listTasks(config);
    return print(
      items,
      items.map((item) => item.name + (item.ready ? "" : " (incomplete)")),
    );
  }
  if (action === "create" && name) {
    const task = await createTask(config, name, loaded.path, selection);
    return print(task, [
      task.workspaceRoot,
      "Branch: " + task.branch,
      ...task.completed,
    ]);
  }
  throw new Error(
    "Use gsec task create <name>, task list, task status [name], task check [name] or task remove <name> [--yes]",
  );
}
