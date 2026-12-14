import { loadConfig } from "../config/load-config.js";
import { resolveConfigForCurrentMachine } from "../config/machine-paths.js";
import {
  createTask,
  listTasks,
  removeTask,
  taskStatus,
} from "../workspace/tasks.js";

export async function runTask(
  action: string,
  name: string | undefined,
  options: { config?: string; json?: boolean; yes?: boolean },
) {
  const loaded = await loadConfig(options.config);
  const config = await resolveConfigForCurrentMachine(loaded.config);
  const print = (data: unknown, lines: string[]) =>
    console.log(
      options.json ? JSON.stringify(data, null, 2) : lines.join("\n"),
    );
  if (options.yes && action !== "remove")
    throw new Error("--yes is only for task remove");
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
    const task = await createTask(config, name, loaded.path);
    return print(task, [
      task.workspaceRoot,
      "Branch: " + task.branch,
      ...task.completed,
    ]);
  }
  if (action === "status" && name) {
    const task = await taskStatus(config, name);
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
  throw new Error(
    "Use gsec task create <name>, task list, task status <name> or task remove <name> [--yes]",
  );
}
