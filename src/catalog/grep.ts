import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { GhqWsConfig } from "../config/schema.js";
import { isNodeErrorCode } from "../shared/node-error.js";
import { mapRepositories } from "./map-repositories.js";
import { checkedSource } from "./store.js";

const run = promisify(execFile);
type Hit = { repository: string; file: string; line: number; text: string };
export async function grepRepositories(config: GhqWsConfig, term: string) {
  if (!term.trim()) throw new Error("Specify a non-empty literal");
  const results = await mapRepositories(config.repos, async (repo) => {
    const hits: Hit[] = [];
    const repository = [repo.category, repo.name].join("/");
    const cwd = await checkedSource(config, repo);
    if (!cwd) return { hits, missing: [repository] };
    let stdout: string;
    try {
      ({ stdout } = await run(
        "rg",
        [
          "--no-config",
          "--json",
          "--fixed-strings",
          "--no-follow",
          "--no-hidden",
          "--glob",
          "!**/{node_modules,dist,vendor}/**",
          "--glob",
          "!*.{pem,key,p12,pfx}",
          "--glob",
          "!.env*",
          "-e",
          term,
          ".",
        ],
        { cwd, maxBuffer: 8 * 1024 * 1024, timeout: 30000 },
      ));
    } catch (error) {
      if (isNodeErrorCode(error, "ENOENT"))
        throw new Error("gsec grep requires ripgrep (rg) on PATH");
      if ((error as { code?: number }).code === 1) return { hits, missing: [] };
      throw new Error(
        "ripgrep failed for " +
          repository +
          ". Check access or narrow your search.",
        { cause: error },
      );
    }
    for (const line of stdout.split("\n")) {
      if (!line) continue;
      const { type, data } = JSON.parse(line);
      if (type !== "match") continue;
      const file =
        data.path.text ?? Buffer.from(data.path.bytes, "base64").toString();
      const text =
        data.lines.text ?? Buffer.from(data.lines.bytes, "base64").toString();
      hits.push({
        repository,
        file: file.replace(/^\.[/\\]/, ""),
        line: data.line_number,
        text: text.trimEnd(),
      });
    }
    return { hits, missing: [] };
  });
  return {
    hits: results.flatMap((r) => r.hits),
    missing: results.flatMap((r) => r.missing),
  };
}
