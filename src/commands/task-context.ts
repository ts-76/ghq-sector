import path from "node:path";
import { realpath, readFile } from "node:fs/promises";
import { loadConfig } from "../config/load-config.js";
import { resolveConfigForCurrentMachine } from "../config/machine-paths.js";
import { assertMetadataFile } from "../workspace/safe-links.js";

// Only inspect the fixed task layout. Never discover arbitrary parent config files.
function taskRoot() {
  for (
    let dir = process.cwd();
    dir !== path.dirname(dir);
    dir = path.dirname(dir)
  ) {
    if (
      path.basename(path.dirname(dir)) === "tasks" &&
      path.basename(path.dirname(path.dirname(dir))) === ".ghq-sector"
    )
      return dir;
  }
}

export async function resolveTaskContext(configPath?: string, task?: string) {
  const root = taskRoot();
  if (!root) {
    const loaded = await loadConfig(configPath);
    return { base: await resolveConfigForCurrentMachine(loaded.config), task };
  }
  const name = path.basename(root);
  if (task !== undefined && task !== name)
    throw new Error("Conflicting task: current task is " + name);
  const file = path.join(root, "task.json");
  await assertMetadataFile(root, file);
  const record = JSON.parse(await readFile(file, "utf8"));
  if (record?.name !== name || record.ready !== true)
    throw new Error("Invalid or incomplete task: " + name);
  if (
    !configPath &&
    !(
      typeof record.configPath === "string" &&
      path.isAbsolute(record.configPath)
    )
  )
    throw new Error(
      "Task has no config path. Pass --config or run from the original config directory with --task " +
        name,
    );
  const loaded = await loadConfig(configPath ?? record.configPath);
  const config = await resolveConfigForCurrentMachine(loaded.config);
  const cwd = record.configCwd ?? process.cwd();
  if (typeof cwd !== "string" || !path.isAbsolute(cwd))
    throw new Error("Invalid task origin");
  const base = {
    ...config,
    ghqRoot: path.resolve(cwd, config.ghqRoot),
    workspaceRoot: path.resolve(cwd, config.workspaceRoot),
  };
  if (
    (await realpath(
      path.join(base.workspaceRoot, ".ghq-sector", "tasks", name),
    )) !== root
  )
    throw new Error("Task does not belong to this workspace");
  return { base, task: name };
}
