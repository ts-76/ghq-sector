import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

export function listPackageFiles(bytes) {
  const listing = execFileSync("tar", ["-tzf", "-"], {
    input: bytes,
    encoding: "utf8",
  });
  const files = new Set();
  for (const file of listing.trimEnd().split("\n")) {
    assert.ok(!files.has(file), `Duplicate archive entry: ${file}`);
    files.add(file);
  }
  return files;
}
