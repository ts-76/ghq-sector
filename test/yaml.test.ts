import { writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, it } from "vitest";
import YAML from "yaml";
import { loadConfig } from "../src/config/load-config.js";
import { serializeConfig } from "../src/config/serialize-config.js";
import { createConfig, makeTempRoot } from "./helpers.js";

it("round-trips existing YAML configs and preserves ambiguous strings", async () => {
  const root = await makeTempRoot();
  const file = path.join(root, "ghq-sector.config.yml");
  const config = createConfig(root);
  config.repos[0].description = "注文: API #1\n次の行";
  config.repos[0].tags = ["true", "null", "001", "2026-12-14", "yes", "1e3"];
  await writeFile(file, YAML.stringify(config));
  const loaded = await loadConfig(file);
  expect(loaded.config).toEqual(config);
  const saved = serializeConfig(file, loaded.config);
  expect(YAML.parse(saved)).toEqual(config);
  await writeFile(file, saved);
  expect((await loadConfig(file)).config).toEqual(config);
});

it("supports shared YAML values and rejects duplicate keys, cycles and excessive aliases", async () => {
  const root = await makeTempRoot();
  const file = path.join(root, "ghq-sector.config.yaml");
  const base =
    "ghqRoot: /ghq\nworkspaceRoot: /ws\ncategories: &names [apps]\nrepos: []\n";
  await writeFile(file, base + "hooks: {afterInit: *names}\n");
  expect((await loadConfig(file)).config.hooks?.afterInit).toEqual(["apps"]);
  for (const extra of [
    "repos: []",
    "---\nrepos: []",
    "cycle: &a [*a]",
    "items: [" + Array(101).fill("*names").join(",") + "]",
  ]) {
    await writeFile(file, base + extra);
    await expect(loadConfig(file)).rejects.toThrow("invalid config");
  }
});
