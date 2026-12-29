import { defineConfig } from "vite-plus";

export default defineConfig({
  lint: {
    categories: {
      correctness: "error",
    },
    jsPlugins: ["./tools/oxlint/fs-absence.js"],
    rules: {
      "fs-absence/enoent-only": "error",
    },
    ignorePatterns: ["**/dist/**", "**/node_modules/**"],
  },
  fmt: {
    printWidth: 80,
    sortPackageJson: false,
    ignorePatterns: [
      "**/*.md",
      "**/package-lock.json",
      "**/dist/**",
      "**/node_modules/**",
      "**/*.mdx",
      "**/*.yaml",
      "**/*.yml",
      "**/*.lock",
      "**/.beads/**",
    ],
    svelte: {
      indentScriptAndStyle: false,
      sortOrder: "none",
    },
    overrides: [
      {
        files: ["**/*.yml", "**/*.yaml"],
        options: {
          singleQuote: true,
        },
      },
    ],
  },
});
