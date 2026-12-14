import type { GhqWsConfig } from "./schema.js";
import { serializeConfig as serialize } from "./serialize.js";

export function serializeConfig(configPath: string, config: GhqWsConfig) {
  return serialize(config, configPath.endsWith(".json") ? "json" : "yaml");
}
