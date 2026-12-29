// Bun's install hook does not run when pnpm resolves the workspace.
import { readFile } from "node:fs/promises";
import { scanner } from "@socketsecurity/bun-security-scanner";
import { parseAllDocuments } from "yaml";

const documents = parseAllDocuments(await readFile("pnpm-lock.yaml", "utf8"));
const packages = new Map();
for (const document of documents) {
  if (document.errors.length) throw document.errors[0];
  for (const key of Object.keys(document.toJS().packages)) {
    const at = key.lastIndexOf("@");
    if (at <= 0 || at === key.length - 1)
      throw new Error(`Invalid lock entry: ${key}`);
    packages.set(key, { name: key.slice(0, at), version: key.slice(at + 1) });
  }
}
if (!packages.size) throw new Error("No locked dependencies to scan");
const alerts = await scanner.scan({ packages: [...packages.values()] });
for (const alert of alerts) {
  console.error(alert.level, alert.package, alert.url, alert.description);
  if (alert.level === "fatal") process.exitCode = 1;
}
console.log(`Socket scanned ${packages.size} locked packages`);
