import { readFileSync } from "node:fs";
import { defineConfig } from "tsdown";

const bundled = ["cac", "js-yaml", "smol-toml", "valibot"];
const notices = bundled.map((name) => {
  const file = name === "valibot" ? "LICENSE.md" : "LICENSE";
  const text = readFileSync(`node_modules/${name}/${file}`, "utf8");
  return `/*! ${name}\n${text.trim()}\n*/`;
});

export default defineConfig({
  entry: ["src/cli/main.ts"],
  format: "esm",
  outDir: "dist/cli",
  target: "node20",
  clean: true,
  minify: true,
  deps: { alwaysBundle: bundled, onlyBundle: bundled },
  footer: notices.join("\n"),
  sourcemap: false,
  dts: false,
  shims: false,
  platform: "node",
});
