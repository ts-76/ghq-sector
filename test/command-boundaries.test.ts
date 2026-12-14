import { mkdir, readFile, symlink, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { GhqWsConfig } from "../src/config/schema.js";
import { createConfig, importFresh, makeTempRoot } from "./helpers.js";

describe("config loading", () => {
  it("loads a config when given a direct config file path", async () => {
    const root = await makeTempRoot();
    const configPath = path.join(root, "custom-config.json");
    const config = createConfig(root);

    await writeFile(configPath, JSON.stringify(config, null, 2), "utf8");

    const { loadConfig } = await importFresh<
      typeof import("../src/config/load-config.js")
    >("../src/config/load-config.js");
    const loaded = await loadConfig(configPath);

    expect(loaded).toEqual({
      path: configPath,
      config,
      raw: JSON.stringify(config, null, 2),
    });
  });

  it("reports a missing direct config file as not found", async () => {
    const root = await makeTempRoot();
    const configPath = path.join(root, "missing-config.json");

    const { loadConfig } = await importFresh<
      typeof import("../src/config/load-config.js")
    >("../src/config/load-config.js");

    await expect(loadConfig(configPath)).rejects.toThrow(
      "config file not found",
    );
  });
});

describe("init workflow", () => {
  it("passes the created config path to runEdit when opening the editor", async () => {
    const root = await makeTempRoot();
    const cwd = path.join(root, "config-home");
    const ghqRoot = path.join(root, "ghq");
    const workspaceRoot = path.join(root, "workspace");
    const runEdit = vi.fn(async () => undefined);

    await mkdir(cwd, { recursive: true });

    vi.doMock("../src/shared/gh.js", () => ({
      listGhOwnerCandidates: vi.fn(async () => [
        { login: "ts-76", active: true },
      ]),
    }));
    vi.doMock("../src/shared/prompt.js", () => ({
      prompt: vi.fn(async () => "y"),
      selectFromChoices: vi.fn(async () => ({ index: 0 })),
    }));
    vi.doMock("../src/resources/copy-resources.js", () => ({
      copyResources: vi.fn(async () => []),
    }));
    vi.doMock("../src/workspace/generate-code-workspace.js", () => ({
      generateCodeWorkspace: vi.fn(async () => null),
    }));
    vi.doMock("../src/hooks/run-hooks.js", () => ({
      runHooks: vi.fn(async () => []),
    }));
    vi.doMock("../src/commands/edit.js", () => ({
      runEdit,
    }));

    const previousCwd = process.cwd();
    process.chdir(cwd);

    try {
      const { runInit } = await importFresh<
        typeof import("../src/commands/init.js")
      >("../src/commands/init.js");

      await runInit({
        ghqRoot,
        workspaceRoot,
        format: "json",
      });

      expect(
        JSON.parse(
          await readFile(
            path.join(workspaceRoot, ".ghq-sector/index.json"),
            "utf8",
          ),
        ).repositories,
      ).toEqual([]);
      expect(runEdit).toHaveBeenCalledWith({
        config: path.join(cwd, "ghq-sector.config.json"),
      });
    } finally {
      process.chdir(previousCwd);
    }
  });

  it("preserves explicit non-home absolute roots during init", async () => {
    const root = await makeTempRoot();
    const cwd = path.join(root, "config-home");

    await mkdir(cwd, { recursive: true });

    vi.doMock("../src/shared/gh.js", () => ({
      listGhOwnerCandidates: vi.fn(async () => []),
    }));
    vi.doMock("../src/resources/copy-resources.js", () => ({
      copyResources: vi.fn(async () => []),
    }));
    vi.doMock("../src/workspace/generate-code-workspace.js", () => ({
      generateCodeWorkspace: vi.fn(async () => null),
    }));
    vi.doMock("../src/hooks/run-hooks.js", () => ({
      runHooks: vi.fn(async () => []),
    }));

    const previousCwd = process.cwd();
    process.chdir(cwd);

    try {
      const { runInit } = await importFresh<
        typeof import("../src/commands/init.js")
      >("../src/commands/init.js");

      await runInit({
        ghqRoot: path.join(root, "ghq"),
        workspaceRoot: path.join(root, "workspace", "sub"),
        format: "json",
        yes: true,
      });

      const saved = JSON.parse(
        await readFile(path.join(cwd, "ghq-sector.config.json"), "utf8"),
      ) as GhqWsConfig;

      expect(saved.ghqRoot).toBe(path.join(root, "ghq"));
      expect(saved.workspaceRoot).toBe(path.join(root, "workspace", "sub"));
    } finally {
      process.chdir(previousCwd);
    }
  });

  it("uses runtime-expanded workspace roots for init filesystem operations", async () => {
    const root = await makeTempRoot();
    vi.spyOn(os, "homedir").mockReturnValue(root);
    const cwd = path.join(root, "config-home");
    const copyResources = vi.fn(async () => []);
    const generateCodeWorkspace = vi.fn(async () => null);

    await mkdir(cwd, { recursive: true });

    vi.doMock("../src/shared/gh.js", () => ({
      listGhOwnerCandidates: vi.fn(async () => []),
    }));
    vi.doMock("../src/resources/copy-resources.js", () => ({
      copyResources,
    }));
    vi.doMock("../src/workspace/generate-code-workspace.js", () => ({
      generateCodeWorkspace,
    }));
    vi.doMock("../src/hooks/run-hooks.js", () => ({
      runHooks: vi.fn(async () => []),
    }));

    const previousCwd = process.cwd();
    process.chdir(cwd);

    try {
      const { runInit } = await importFresh<
        typeof import("../src/commands/init.js")
      >("../src/commands/init.js");
      const home = root;

      await runInit({
        ghqRoot: "~/ghq",
        workspaceRoot: "~/workspace/sub",
        format: "json",
        yes: true,
      });

      expect(copyResources).toHaveBeenCalledWith(
        expect.objectContaining({
          ghqRoot: path.join(home, "ghq"),
          workspaceRoot: path.join(home, "workspace", "sub"),
        }),
        cwd,
      );
      expect(generateCodeWorkspace).toHaveBeenCalledWith(
        expect.objectContaining({
          ghqRoot: path.join(home, "ghq"),
          workspaceRoot: path.join(home, "workspace", "sub"),
        }),
      );
    } finally {
      process.chdir(previousCwd);
    }
  });
});

describe("apply workflow", () => {
  it("returns fetched/already-present repos and sync/copy results via runApply", async () => {
    const config = createConfig("/tmp/project");
    const runtimeConfig = {
      ...config,
      ghqRoot: "/detected/ghq",
      workspaceRoot: "/resolved/workspace",
    };

    const loadConfig = vi.fn(async () => ({
      path: "/tmp/project/ghq-sector.config.json",
      config,
    }));
    const ensureRepos = vi.fn(async () => ({
      fetched: ["github.com/ts-76/dotfiles"],
      alreadyPresent: ["github.com/ts-76/life"],
    }));
    const runSync = vi.fn(async () => ({
      configPath: "/tmp/project/ghq-sector.config.json",
      workspaceRoot: "/tmp/project/workspace",
      linkedCount: 2,
      skippedCount: 1,
      copiedResourcesCount: 3,
      codeWorkspacePath: "/tmp/project/workspace/main.code-workspace",
      agentsMdPath: "/tmp/project/workspace/AGENTS.md",
    }));
    const copyConfigToWorkspace = vi.fn(
      async () => "/tmp/project/workspace/ghq-sector.config.json",
    );

    vi.doMock("../src/config/load-config.js", () => ({ loadConfig }));
    vi.doMock("../src/config/machine-paths.js", () => ({
      getRuntimePaths: vi.fn(async () => ({
        configuredGhqRoot: config.ghqRoot,
        configuredWorkspaceRoot: config.workspaceRoot,
        resolvedGhqRoot: runtimeConfig.ghqRoot,
        resolvedWorkspaceRoot: runtimeConfig.workspaceRoot,
      })),
    }));
    vi.doMock("../src/ghq/ensure-repos.js", () => ({ ensureRepos }));
    vi.doMock("../src/commands/sync.js", () => ({ runSync }));
    vi.doMock("../src/config/copy-config-to-workspace.js", () => ({
      copyConfigToWorkspace,
    }));

    const { runApply } = await importFresh<
      typeof import("../src/commands/apply.js")
    >("../src/commands/apply.js");
    const result = await runApply("/tmp/project");

    expect(loadConfig).toHaveBeenCalledWith("/tmp/project");
    expect(ensureRepos).toHaveBeenCalledWith(runtimeConfig);
    expect(runSync).toHaveBeenCalledWith(
      { path: "/tmp/project/ghq-sector.config.json", config: runtimeConfig },
      expect.any(Function),
    );
    expect(copyConfigToWorkspace).toHaveBeenCalledWith(
      "/tmp/project/ghq-sector.config.json",
      runtimeConfig,
    );
    expect(result).toEqual({
      configPath: "/tmp/project/ghq-sector.config.json",
      workspaceRoot: "/tmp/project/workspace",
      linkedCount: 2,
      skippedCount: 1,
      copiedResourcesCount: 3,
      codeWorkspacePath: "/tmp/project/workspace/main.code-workspace",
      agentsMdPath: "/tmp/project/workspace/AGENTS.md",
      copiedConfigPath: "/tmp/project/workspace/ghq-sector.config.json",
      fetchedRepos: ["github.com/ts-76/dotfiles"],
      alreadyPresentRepos: ["github.com/ts-76/life"],
    });
  });

  it("passes a direct config path through runApply", async () => {
    const config = createConfig("/tmp/project");
    const directConfigPath = "/tmp/project/custom-config.json";

    const loadConfig = vi.fn(async () => ({
      path: directConfigPath,
      config,
    }));
    const ensureRepos = vi.fn(async () => ({
      fetched: [],
      alreadyPresent: [],
    }));
    const runSync = vi.fn(async () => ({
      configPath: directConfigPath,
      workspaceRoot: "/tmp/project/workspace",
      linkedCount: 2,
      skippedCount: 0,
      copiedResourcesCount: 0,
      codeWorkspacePath: "/tmp/project/workspace/main.code-workspace",
      agentsMdPath: "/tmp/project/workspace/AGENTS.md",
    }));
    const copyConfigToWorkspace = vi.fn(async () => directConfigPath);

    vi.doMock("../src/config/load-config.js", () => ({ loadConfig }));
    vi.doMock("../src/config/machine-paths.js", () => ({
      getRuntimePaths: vi.fn(async () => ({
        configuredGhqRoot: config.ghqRoot,
        configuredWorkspaceRoot: config.workspaceRoot,
        resolvedGhqRoot: config.ghqRoot,
        resolvedWorkspaceRoot: config.workspaceRoot,
      })),
    }));
    vi.doMock("../src/ghq/ensure-repos.js", () => ({ ensureRepos }));
    vi.doMock("../src/commands/sync.js", () => ({ runSync }));
    vi.doMock("../src/config/copy-config-to-workspace.js", () => ({
      copyConfigToWorkspace,
    }));

    const { runApply } = await importFresh<
      typeof import("../src/commands/apply.js")
    >("../src/commands/apply.js");

    await runApply(directConfigPath);

    expect(loadConfig).toHaveBeenCalledWith(directConfigPath);
    expect(runSync).toHaveBeenCalledWith(
      { path: directConfigPath, config },
      expect.any(Function),
    );
  });

  it("syncs and copies the same config snapshot loaded before ensuring repos", async () => {
    const root = await makeTempRoot();
    const config = createConfig(root);
    config.repos = config.repos.slice(0, 1);
    const configPath = path.join(root, "config.json");
    const loadConfig = vi
      .fn()
      .mockResolvedValueOnce({ path: configPath, config })
      .mockRejectedValueOnce(new Error("external edit made config unreadable"));
    const source = path.join(config.ghqRoot, "github.com", "ts-76", "life");
    await mkdir(source, { recursive: true });
    vi.doMock("../src/config/load-config.js", () => ({ loadConfig }));
    vi.doMock("../src/shared/ghq.js", () => ({
      getGhqRoot: vi.fn(async () => config.ghqRoot),
    }));
    const ensureRepos = vi.fn(async () => ({
      fetched: [],
      alreadyPresent: [],
    }));
    vi.doMock("../src/ghq/ensure-repos.js", () => ({ ensureRepos }));
    const { runApply } = await importFresh<
      typeof import("../src/commands/apply.js")
    >("../src/commands/apply.js");
    await expect(runApply(configPath)).resolves.toMatchObject({
      configPath,
      copiedConfigPath: path.join(config.workspaceRoot, "config.json"),
      linkedCount: 1,
    });
    expect(loadConfig).toHaveBeenCalledTimes(1);
    expect(ensureRepos).toHaveBeenCalledTimes(1);
  });

  it("does not fetch a repository when its source is unreadable", async () => {
    const root = await makeTempRoot();
    const config = createConfig(root);
    const ghqGet = vi.fn(async () => undefined);
    vi.doMock("../src/ghq/ghq-get.js", () => ({ ghqGet }));
    vi.doMock("node:fs/promises", async () => {
      const actual =
        await vi.importActual<typeof import("node:fs/promises")>(
          "node:fs/promises",
        );
      return {
        ...actual,
        access: vi.fn(async () => {
          throw Object.assign(new Error("permission denied"), {
            code: "EACCES",
          });
        }),
      };
    });
    const { ensureRepos } = await importFresh<
      typeof import("../src/ghq/ensure-repos.js")
    >("../src/ghq/ensure-repos.js");

    await expect(ensureRepos(config)).rejects.toMatchObject({ code: "EACCES" });
    expect(ghqGet).not.toHaveBeenCalled();
  });

  it("ghq gets only missing repos in ensureRepos and runs clone hooks around them", async () => {
    const root = await makeTempRoot();
    const config = createConfig(root);
    const presentSource = path.join(
      config.ghqRoot,
      "github.com",
      "ts-76",
      "life",
    );
    const missingSource = path.join(
      config.ghqRoot,
      "github.com",
      "ts-76",
      "dotfiles",
    );
    const hookCalls: Array<Record<string, unknown>> = [];
    const ghqGet = vi.fn(async () => {
      await mkdir(missingSource, { recursive: true });
    });
    const runHooks = vi.fn(async (_hooks, variables) => {
      hookCalls.push(variables);
    });

    await mkdir(presentSource, { recursive: true });
    await mkdir(config.workspaceRoot, { recursive: true });

    vi.doMock("../src/ghq/ghq-get.js", () => ({ ghqGet }));
    vi.doMock("../src/hooks/run-hooks.js", () => ({ runHooks }));

    const { ensureRepos } = await importFresh<
      typeof import("../src/ghq/ensure-repos.js")
    >("../src/ghq/ensure-repos.js");

    const result = await ensureRepos(config);

    expect(result).toEqual({
      fetched: ["github.com/ts-76/dotfiles"],
      alreadyPresent: ["github.com/ts-76/life"],
    });
    expect(ghqGet).toHaveBeenCalledTimes(1);
    expect(ghqGet).toHaveBeenCalledWith("github.com/ts-76/dotfiles");
    expect(hookCalls).toEqual([
      {
        provider: "github.com",
        owner: "ts-76",
        repo: "dotfiles",
        category: "tools",
        ghqPath: missingSource,
        workspacePath: path.join(config.workspaceRoot, "tools", "dotfiles"),
        ghqRoot: config.ghqRoot,
        workspaceRoot: config.workspaceRoot,
      },
      {
        provider: "github.com",
        owner: "ts-76",
        repo: "dotfiles",
        category: "tools",
        ghqPath: missingSource,
        workspacePath: path.join(config.workspaceRoot, "tools", "dotfiles"),
        ghqRoot: config.ghqRoot,
        workspaceRoot: config.workspaceRoot,
      },
    ]);
  });
});

describe("clone workflow", () => {
  it("resolves runtime roots before clone-side repo and workspace operations", async () => {
    const config = {
      ...createConfig("/tmp/project"),
      ghqRoot: "/Users/other/ghq",
      workspaceRoot: "/Users/other/workspace/sub",
    };
    const runtimeConfig = {
      ...config,
      ghqRoot: "/resolved/ghq",
      workspaceRoot: "/resolved/workspace",
    };
    const saveConfig = vi.fn(async () => undefined);
    const ghqGet = vi.fn(async () => undefined);
    const syncWorkspace = vi.fn(async () => ({
      workspaceRoot: runtimeConfig.workspaceRoot,
      linked: ["one"],
      skipped: [],
      agentSkills: {
        linked: [],
        removed: [],
        duplicateCount: 0,
        warningCount: 0,
        reports: {
          json: "/resolved/workspace/.ghq-sector/agent-skills-report.json",
          markdown: "/resolved/workspace/.ghq-sector/agent-skills-report.md",
        },
        byProvider: {
          agents: { linkedCount: 0 },
          claude: { linkedCount: 0 },
        },
      },
    }));
    const copyResources = vi.fn(async () => []);
    const generateCodeWorkspace = vi.fn(async () => null);
    const generateAgentsMd = vi.fn(async () => "/resolved/workspace/AGENTS.md");
    const runHooks = vi.fn(async () => []);
    const accessSpy = vi.fn(async () => undefined);

    vi.doMock("../src/config/machine-paths.js", () => ({
      resolveConfigForCurrentMachine: vi.fn(async () => runtimeConfig),
    }));
    vi.doMock("../src/config/save-config.js", () => ({ saveConfig }));
    vi.doMock("../src/ghq/ghq-get.js", () => ({ ghqGet }));
    vi.doMock("../src/workspace/sync-workspace.js", () => ({ syncWorkspace }));
    vi.doMock("../src/resources/copy-resources.js", () => ({ copyResources }));
    vi.doMock("../src/workspace/generate-code-workspace.js", () => ({
      generateCodeWorkspace,
    }));
    vi.doMock("../src/workspace/generate-agents-md.js", () => ({
      generateAgentsMd,
    }));
    vi.doMock("../src/hooks/run-hooks.js", () => ({ runHooks }));
    vi.doMock("node:fs/promises", async () => {
      const actual =
        await vi.importActual<typeof import("node:fs/promises")>(
          "node:fs/promises",
        );
      return {
        ...actual,
        access: accessSpy,
      };
    });

    const { runClone } = await importFresh<
      typeof import("../src/commands/clone.js")
    >("../src/commands/clone.js");

    const result = await runClone(config, {
      repository: "owner/repo",
      category: "projects",
      configPath: "/tmp/project/ghq-sector.config.json",
      yes: true,
    });

    expect(accessSpy).toHaveBeenCalledWith(
      path.join(runtimeConfig.ghqRoot, "github.com", "owner", "repo"),
    );
    expect(runHooks).toHaveBeenCalledWith(
      runtimeConfig.hooks?.beforeClone,
      expect.objectContaining({
        ghqRoot: runtimeConfig.ghqRoot,
        workspaceRoot: runtimeConfig.workspaceRoot,
      }),
    );
    expect(saveConfig).toHaveBeenCalledWith(
      "/tmp/project/ghq-sector.config.json",
      expect.objectContaining({
        ghqRoot: runtimeConfig.ghqRoot,
        workspaceRoot: runtimeConfig.workspaceRoot,
      }),
    );
    expect(syncWorkspace).toHaveBeenCalledWith(
      expect.objectContaining({
        ghqRoot: runtimeConfig.ghqRoot,
        workspaceRoot: runtimeConfig.workspaceRoot,
      }),
    );
    expect(result.sourcePath).toBe(
      path.join(runtimeConfig.ghqRoot, "github.com", "owner", "repo"),
    );
    expect(result.destinationPath).toBe(
      path.join(runtimeConfig.workspaceRoot, "projects", "repo"),
    );
  });

  it("preserves existing repo tags and description when recloning the same repo", async () => {
    const config = {
      ...createConfig("/tmp/project"),
      repos: [
        {
          provider: "github.com",
          owner: "owner",
          name: "repo",
          category: "projects",
          description: "Existing short summary",
          tags: ["cli", "oss"],
        },
      ],
    };
    const saveConfig = vi.fn(async () => undefined);
    const ghqGet = vi.fn(async () => undefined);
    const syncWorkspace = vi.fn(async () => ({
      workspaceRoot: config.workspaceRoot,
      linked: ["one"],
      skipped: [],
      agentSkills: {
        linked: [],
        removed: [],
        duplicateCount: 0,
        warningCount: 0,
        reports: {
          json: "/tmp/project/workspace/.ghq-sector/agent-skills-report.json",
          markdown: "/tmp/project/workspace/.ghq-sector/agent-skills-report.md",
        },
        byProvider: {
          agents: { linkedCount: 0 },
          claude: { linkedCount: 0 },
        },
      },
    }));

    vi.doMock("../src/config/machine-paths.js", () => ({
      resolveConfigForCurrentMachine: vi.fn(async () => config),
    }));
    vi.doMock("../src/config/save-config.js", () => ({ saveConfig }));
    vi.doMock("../src/ghq/ghq-get.js", () => ({ ghqGet }));
    vi.doMock("../src/workspace/sync-workspace.js", () => ({ syncWorkspace }));
    vi.doMock("../src/resources/copy-resources.js", () => ({
      copyResources: vi.fn(async () => []),
    }));
    vi.doMock("../src/workspace/generate-code-workspace.js", () => ({
      generateCodeWorkspace: vi.fn(async () => null),
    }));
    vi.doMock("../src/workspace/generate-agents-md.js", () => ({
      generateAgentsMd: vi.fn(async () => "/tmp/project/workspace/AGENTS.md"),
    }));
    vi.doMock("../src/hooks/run-hooks.js", () => ({
      runHooks: vi.fn(async () => []),
    }));
    vi.doMock("node:fs/promises", async () => {
      const actual =
        await vi.importActual<typeof import("node:fs/promises")>(
          "node:fs/promises",
        );
      return {
        ...actual,
        access: vi.fn(async () => undefined),
      };
    });

    const { runClone } = await importFresh<
      typeof import("../src/commands/clone.js")
    >("../src/commands/clone.js");

    const result = await runClone(config, {
      repository: "owner/repo",
      category: "projects",
      configPath: "/tmp/project/ghq-sector.config.json",
      yes: true,
    });

    expect(result.repo.description).toBe("Existing short summary");
    expect(result.repo.tags).toEqual(["cli", "oss"]);
    expect(saveConfig).toHaveBeenCalledWith(
      "/tmp/project/ghq-sector.config.json",
      expect.objectContaining({
        repos: [
          expect.objectContaining({
            provider: "github.com",
            owner: "owner",
            name: "repo",
            category: "projects",
            description: "Existing short summary",
            tags: ["cli", "oss"],
          }),
        ],
      }),
    );
  });
});

describe("sync workflow", () => {
  it("syncs workspace links, resources, and code workspace via runSync", async () => {
    const config = createConfig("/tmp/project");
    const resolvedConfig = {
      ...config,
      ghqRoot: "/resolved/ghq",
      workspaceRoot: "/resolved/workspace",
    };
    const loadConfig = vi.fn(async () => ({
      path: "/tmp/project/ghq-sector.config.json",
      config,
    }));
    const syncWorkspace = vi.fn(async () => ({
      workspaceRoot: resolvedConfig.workspaceRoot,
      linked: ["one", "two"],
      skipped: ["missing"],
      agentSkills: {
        linked: ["skill-one", "skill-two"],
        removed: [],
        duplicateCount: 1,
        warningCount: 2,
        reports: {
          json: "/tmp/project/workspace/.ghq-sector/agent-skills-report.json",
          markdown: "/tmp/project/workspace/.ghq-sector/agent-skills-report.md",
        },
        byProvider: {
          agents: { linkedCount: 1 },
          claude: { linkedCount: 1 },
        },
      },
    }));
    const copyResources = vi.fn(async () => ["a", "b"]);
    const generateCodeWorkspace = vi.fn(
      async () => "/tmp/project/workspace/main.code-workspace",
    );
    const generateAgentsMd = vi.fn(async () => "/resolved/workspace/AGENTS.md");

    vi.doMock("../src/config/load-config.js", () => ({ loadConfig }));
    vi.doMock("../src/config/machine-paths.js", () => ({
      resolveConfigForCurrentMachine: vi.fn(async () => resolvedConfig),
    }));
    vi.doMock("../src/workspace/sync-workspace.js", () => ({ syncWorkspace }));
    vi.doMock("../src/resources/copy-resources.js", () => ({ copyResources }));
    vi.doMock("../src/workspace/generate-code-workspace.js", () => ({
      generateCodeWorkspace,
    }));
    vi.doMock("../src/workspace/generate-agents-md.js", () => ({
      generateAgentsMd,
    }));

    const { runSync } = await importFresh<
      typeof import("../src/commands/sync.js")
    >("../src/commands/sync.js");
    const result = await runSync("/tmp/project");

    expect(syncWorkspace).toHaveBeenCalledWith(resolvedConfig);
    expect(copyResources).toHaveBeenCalledWith(resolvedConfig, "/tmp/project");
    expect(generateCodeWorkspace).toHaveBeenCalledWith(resolvedConfig);
    expect(generateAgentsMd).toHaveBeenCalledWith(
      resolvedConfig,
      "/tmp/project/ghq-sector.config.json",
    );
    expect(result).toEqual({
      configPath: "/tmp/project/ghq-sector.config.json",
      workspaceRoot: resolvedConfig.workspaceRoot,
      linkedCount: 2,
      skippedCount: 1,
      copiedResourcesCount: 2,
      codeWorkspacePath: "/tmp/project/workspace/main.code-workspace",
      agentsMdPath: "/resolved/workspace/AGENTS.md",
      agentSkills: {
        linkedCount: 2,
        duplicateCount: 1,
        warningCount: 2,
        reports: {
          json: "/tmp/project/workspace/.ghq-sector/agent-skills-report.json",
          markdown: "/tmp/project/workspace/.ghq-sector/agent-skills-report.md",
        },
        byProvider: {
          agents: { linkedCount: 1 },
          claude: { linkedCount: 1 },
        },
      },
    });
  });
});

describe("workspace operations", () => {
  it("syncWorkspace recreates category links and skips missing sources", async () => {
    vi.doUnmock("../src/workspace/sync-workspace.js");
    vi.doUnmock("../src/config/machine-paths.js");
    const root = await makeTempRoot();
    const config = createConfig(root);
    const sourcePath = path.join(config.ghqRoot, "github.com", "ts-76", "life");
    const stalePath = path.join(config.workspaceRoot, "projects", "life");

    await mkdir(sourcePath, { recursive: true });
    await mkdir(path.dirname(stalePath), { recursive: true });
    await symlink(sourcePath, stalePath);

    const { syncWorkspace } = await importFresh<
      typeof import("../src/workspace/sync-workspace.js")
    >("../src/workspace/sync-workspace.js");

    const result = await syncWorkspace(config);
    const linkTarget = await readFile(stalePath, "utf8").catch(() => null);

    expect(result.workspaceRoot).toBe(config.workspaceRoot);
    expect(result.linked).toContain(stalePath);
    expect(result.skipped).toContain(
      path.join(config.ghqRoot, "github.com", "ts-76", "dotfiles"),
    );
    expect(linkTarget).toBeNull();
  });

  it("copyConfigToWorkspace preserves file name and serialized content", async () => {
    const root = await makeTempRoot();
    const config = createConfig(root);
    const sourceConfigPath = path.join(root, "ghq-sector.config.yaml");

    await writeFile(sourceConfigPath, "ghqRoot: /tmp\n", "utf8");

    const { copyConfigToWorkspace } = await importFresh<
      typeof import("../src/config/copy-config-to-workspace.js")
    >("../src/config/copy-config-to-workspace.js");

    const destinationPath = await copyConfigToWorkspace(
      sourceConfigPath,
      config,
    );
    const copied = await readFile(destinationPath, "utf8");

    expect(destinationPath).toBe(
      path.join(config.workspaceRoot, "ghq-sector.config.yaml"),
    );
    expect(copied).toContain(`ghqRoot: ${config.ghqRoot}`);
    expect(copied).toContain(`workspaceRoot: ${config.workspaceRoot}`);
  });

  it("doctor continues local diagnostics without GitHub auth and warns about ghq root drift", async () => {
    const root = await makeTempRoot();
    const config = {
      ...createConfig(root),
      ghqRoot: "/configured/ghq",
      workspaceRoot: path.join(root, "workspace"),
      repos: [],
      resources: [],
    } satisfies GhqWsConfig;
    const configPath = path.join(root, "ghq-sector.config.json");

    await writeFile(configPath, JSON.stringify(config, null, 2), "utf8");
    await mkdir(config.workspaceRoot, { recursive: true });

    vi.doMock("../src/shared/ghq.js", () => ({
      getGhqRoot: vi.fn(async () => "/detected/ghq"),
    }));
    vi.doMock("../src/shared/gh.js", () => ({
      listGhOwnerCandidates: vi.fn(async () => {
        throw new Error("fixture has no GitHub login");
      }),
    }));

    const { runDoctor } = await importFresh<
      typeof import("../src/commands/doctor.js")
    >("../src/commands/doctor.js");

    const result = await runDoctor(configPath);

    expect(result.ghqRoot).toBe("/detected/ghq");
    expect(result.checks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ scope: "gh", level: "warn" }),
        expect.objectContaining({ scope: "config", level: "success" }),
        expect.objectContaining({ scope: "workspace root", level: "success" }),
      ]),
    );
    expect(
      result.checks.some(
        (check) =>
          check.scope === "config ghqRoot" &&
          check.level === "warn" &&
          check.message.includes(
            "configured /configured/ghq, runtime /detected/ghq",
          ),
      ),
    ).toBe(true);
  });

  it("warns about ENOTDIR and continues diagnosing resources and the workspace", async () => {
    const root = await makeTempRoot();
    const config = createConfig(root);
    config.repos = config.repos.slice(0, 1);
    config.agentSkills = { enabled: true, providers: ["agents"] };
    config.resources = [
      { from: "blocked/source", to: "blocked/target" },
      { from: "missing", to: "missing" },
      { from: "present", to: "present" },
    ];
    const configPath = path.join(root, "config.json");
    const editorFile = path.join(config.workspaceRoot, "main.code-workspace");
    const repoSource = path.join(config.ghqRoot, "github.com", "ts-76", "life");
    await mkdir(config.workspaceRoot);
    await mkdir(repoSource, { recursive: true });
    await Promise.all([
      writeFile(configPath, JSON.stringify(config)),
      writeFile(path.join(root, "blocked"), ""),
      writeFile(path.join(root, "present"), ""),
      writeFile(path.join(config.workspaceRoot, "blocked"), ""),
      writeFile(path.join(config.workspaceRoot, "present"), ""),
      writeFile(path.join(repoSource, ".agents"), ""),
      writeFile(editorFile, ""),
    ]);

    vi.doMock("../src/shared/ghq.js", () => ({
      getGhqRoot: vi.fn(async () => config.ghqRoot),
    }));
    vi.doMock("../src/shared/gh.js", () => ({
      listGhOwnerCandidates: vi.fn(async () => []),
    }));
    const { runDoctor } = await importFresh<
      typeof import("../src/commands/doctor.js")
    >("../src/commands/doctor.js");

    const result = await runDoctor(configPath);
    expect(result.ok).toBe(false);
    expect(
      result.checks.filter(({ scope }) => scope === "resource source"),
    ).toEqual([
      {
        scope: "resource source",
        level: "warn",
        message: `cannot inspect (${path.join(root, "blocked/source")}): ENOTDIR`,
      },
      {
        scope: "resource source",
        level: "warn",
        message: `missing (${path.join(root, "missing")})`,
      },
      {
        scope: "resource source",
        level: "info",
        message: `ok (${path.join(root, "present")})`,
      },
    ]);
    expect(result.checks).toContainEqual({
      scope: "resource target",
      level: "warn",
      message: `cannot inspect (${path.join(config.workspaceRoot, "blocked/target")}): ENOTDIR`,
    });
    expect(result.checks).toContainEqual({
      scope: "agent skills",
      level: "warn",
      message: expect.stringContaining("ENOTDIR"),
    });
    expect(result.checks).toContainEqual({
      scope: "code workspace",
      level: "success",
      message: `ok (${editorFile})`,
    });
  });

  it("warns about mismatched repository and skill targets and accepts relative links", async () => {
    const root = await makeTempRoot();
    const config = createConfig(root);
    config.repos = config.repos.slice(0, 1);
    config.agentSkills = { enabled: true, providers: ["agents"] };
    const configPath = path.join(root, "config.json");
    const repoSource = path.join(config.ghqRoot, "github.com", "ts-76", "life");
    const repoLink = path.join(config.workspaceRoot, "projects", "life");
    const skillSource = path.join(repoSource, ".agents", "skills", "fixture");
    const skillLink = path.join(
      config.workspaceRoot,
      ".agents",
      "skills",
      "fixture",
    );
    await mkdir(skillSource, { recursive: true });
    await mkdir(path.dirname(repoLink), { recursive: true });
    await mkdir(path.dirname(skillLink), { recursive: true });
    await writeFile(
      path.join(skillSource, "SKILL.md"),
      "---\nname: fixture\n---\n",
    );
    await writeFile(configPath, JSON.stringify(config));
    await symlink(skillSource, repoLink, "dir");
    await symlink(repoSource, skillLink, "dir");

    const getGhqRoot = vi.fn(async () => config.ghqRoot);
    const listGhOwnerCandidates = vi.fn(async () => []);
    vi.doMock("../src/shared/ghq.js", () => ({ getGhqRoot }));
    vi.doMock("../src/shared/gh.js", () => ({ listGhOwnerCandidates }));
    const { runDoctor } = await importFresh<
      typeof import("../src/commands/doctor.js")
    >("../src/commands/doctor.js");

    const repoScope = "link github.com/ts-76/life";
    const skillScope = "agent skill link .agents";
    const wrong = await runDoctor(configPath);
    expect(wrong.ok).toBe(false);
    expect(wrong.checks).toEqual(
      expect.arrayContaining(
        [repoScope, skillScope].map((scope) =>
          expect.objectContaining({
            scope,
            level: "warn",
            message: expect.stringContaining("unexpected target"),
          }),
        ),
      ),
    );
    expect(getGhqRoot).toHaveBeenCalledTimes(1);
    expect(listGhOwnerCandidates).toHaveBeenCalledTimes(1);

    for (const [link, source] of [
      [repoLink, repoSource],
      [skillLink, skillSource],
    ] as const) {
      await unlink(link);
      await symlink(path.relative(path.dirname(link), source), link, "dir");
    }
    const valid = await runDoctor(configPath);
    expect(valid.checks).toEqual(
      expect.arrayContaining(
        [repoScope, skillScope].map((scope) =>
          expect.objectContaining({ scope, level: "success" }),
        ),
      ),
    );
  });
});
