import { dump } from "js-yaml";
import type { GhqWsConfig } from "./schema.js";

export type ConfigFormat = "json" | "yaml";

export function serializeConfig(config: GhqWsConfig, format: ConfigFormat) {
  if (format === "yaml") {
    return dump(config);
  }

  return `${JSON.stringify(config, null, 2)}\n`;
}
