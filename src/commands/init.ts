import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { CONFIG_CANDIDATES } from "../config/load-config.js";
import { indexPath, refreshCatalog } from "../catalog/store.js";
import { statIfPresent } from "../workspace/safe-links.js";
import { normalizePortableConfig } from "../config/machine-paths.js";
import { type ConfigFormat, serializeConfig } from "../config/serialize.js";
import { createConfigTemplate } from "../config/template.js";
import { runHooks } from "../hooks/run-hooks.js";
import { copyResources } from "../resources/copy-resources.js";
import {
  DEFAULT_CATEGORIES,
  DEFAULT_CONFIG_BASENAME,
} from "../shared/constants.js";
import { listGhOwnerCandidates } from "../shared/gh.js";
import { getGhqRoot } from "../shared/ghq.js";
import { info } from "../shared/logger.js";
import { expandHome } from "../shared/paths.js";
import { prompt, selectFromChoices } from "../shared/prompt.js";
import { generateCodeWorkspace } from "../workspace/generate-code-workspace.js";
import { runEdit } from "./edit.js";

export interface InitOptions {
  ghqRoot?: string;
  workspaceRoot?: string;
  format?: ConfigFormat;
  yes?: boolean;
}

export async function runInit(options: InitOptions) {
  for (const file of CONFIG_CANDIDATES) {
    if (await statIfPresent(path.resolve(file)))
      throw new Error(
        "Config already exists: " +
          file +
          ". Use ghq-sector discover --json or ghq-sector edit.",
      );
  }
  const ghqRoot = expandHome(
    options.ghqRoot ??
      (options.yes
        ? await getGhqRoot()
        : await prompt("ghq root", await getGhqRoot())),
  );
  const workspaceRoot = expandHome(
    options.workspaceRoot ??
      (options.yes
        ? "~/workspace/main"
        : await prompt("workspace root", "~/workspace/main")),
  );
  const format =
    options.format ??
    (options.yes
      ? "json"
      : (await prompt("config format (json/yaml)", "json")) === "yaml"
        ? "yaml"
        : "json");
  const owner = options.yes
    ? await getDefaultOwnerForYesMode()
    : await selectDefaultOwner();

  const runtimeConfig = createConfigTemplate(
    ghqRoot,
    workspaceRoot,
    owner ?? undefined,
  );
  const config = normalizePortableConfig(runtimeConfig);
  const configPath = path.join(
    process.cwd(),
    `${DEFAULT_CONFIG_BASENAME}.${format === "json" ? "json" : "yaml"}`,
  );
  await mkdir(workspaceRoot, { recursive: true });

  for (const category of DEFAULT_CATEGORIES) {
    await mkdir(path.join(workspaceRoot, category), { recursive: true });
  }

  await writeFile(configPath, serializeConfig(config, format), {
    encoding: "utf8",
    flag: "wx",
  });
  const copiedResources = await copyResources(runtimeConfig, process.cwd());
  const codeWorkspacePath = await generateCodeWorkspace(runtimeConfig);
  await runHooks(runtimeConfig.hooks?.afterInit, {
    ghqRoot,
    workspaceRoot,
  });

  if (!(await statIfPresent(indexPath(workspaceRoot))))
    await refreshCatalog(runtimeConfig);
  info(`created config: ${configPath}`);
  info(`prepared workspace root: ${workspaceRoot}`);
  if (config.defaults?.owner) {
    info(`default owner: ${config.defaults.owner}`);
  } else {
    info("default owner: not set (fill config defaults.owner later if needed)");
  }
  if (copiedResources.length > 0) {
    info(`copied resources: ${copiedResources.length}`);
  }
  if (codeWorkspacePath) {
    info(`generated code workspace: ${codeWorkspacePath}`);
  }

  info(
    "Next: run ghq-sector discover --json and ask your agent to propose a config diff for your task.",
  );
  if (!options.yes) {
    const openEditor = await prompt("open config editor now? (y/N)", "N");
    if (["y", "yes"].includes(openEditor.trim().toLowerCase())) {
      await runEdit({ config: configPath });
    }
  }
}

async function getDefaultOwnerForYesMode() {
  try {
    const candidates = await listGhOwnerCandidates();
    return (
      candidates.find((candidate) => candidate.active)?.login ??
      candidates[0]?.login ??
      null
    );
  } catch {
    return null;
  }
}

async function selectDefaultOwner() {
  try {
    const candidates = await listGhOwnerCandidates();
    if (candidates.length === 0) {
      info("gh owner candidates: none (leave defaults.owner empty)");
      return null;
    }

    info("select default owner for shorthand clone:");
    const selection = await selectFromChoices(
      "owner choice",
      [
        ...candidates.map(
          (candidate) =>
            `${candidate.login}${candidate.active ? " (active)" : ""}`,
        ),
        "skip",
      ],
      Math.max(
        0,
        candidates.findIndex((candidate) => candidate.active),
      ),
    );

    if (!selection || selection.index >= candidates.length) {
      return null;
    }

    return candidates[selection.index].login;
  } catch {
    info("gh owner candidates: unavailable (leave defaults.owner empty)");
    return null;
  }
}
