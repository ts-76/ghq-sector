import { spawn } from "node:child_process";
import type { Readable } from "node:stream";
import type { GhqWsConfig, GhqWsRepoConfig } from "../config/schema.js";
import { isNodeErrorCode } from "../shared/node-error.js";
import { mapRepositories } from "./map-repositories.js";
import { checkedSource } from "./availability.js";

type Hit = { repository: string; file: string; line: number; text: string };
type Result = { hits: Hit[]; missing: string[]; truncated?: boolean };

// Enforce the original per-process byte budget even for a single long line.
async function* outputLines(stream: Readable, repository: string) {
  let bytes = 0;
  let pending = "";
  for await (const chunk of stream.setEncoding("utf8")) {
    bytes += Buffer.byteLength(chunk);
    if (bytes > 8 * 1024 * 1024)
      throw new Error(
        "Too much output from " +
          repository +
          ". Narrow your search or lower --limit.",
      );
    const lines = (pending + chunk).split("\n");
    pending = lines.pop()!;
    yield* lines;
  }
  if (pending) yield pending;
}

async function scan(
  config: GhqWsConfig,
  repo: GhqWsRepoConfig,
  term: string,
  remaining?: number,
): Promise<Result> {
  const repository = [repo.category, repo.name].join("/");
  const cwd = await checkedSource(config, repo);
  if (!cwd) return { hits: [], missing: [repository] };
  const hits: Hit[] = [];
  const child = spawn(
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
    { cwd, stdio: ["ignore", "pipe", "ignore"], timeout: 30000 },
  );
  const done = new Promise<number | null | Error>((resolve) => {
    child.once("error", resolve);
    child.once("close", resolve);
  });
  let truncated = false;
  let code: number | null | Error;
  try {
    for await (const line of outputLines(child.stdout, repository)) {
      if (!line) continue;
      const { type, data } = JSON.parse(line);
      if (type !== "match") continue;
      // One extra match distinguishes an exact count from truncated output.
      if (hits.length === remaining) {
        truncated = true;
        break;
      }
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
  } finally {
    if (!child.stdout.readableEnded) child.kill();
    code = await done;
  }
  if (isNodeErrorCode(code, "ENOENT"))
    throw new Error("gsec grep requires ripgrep (rg) on PATH");
  if (!truncated && code !== 0 && code !== 1)
    throw new Error(
      "ripgrep failed for " +
        repository +
        ". Check access or narrow your search.",
      { cause: code },
    );
  return { hits, missing: [], truncated };
}

export async function grepRepositories(
  config: GhqWsConfig,
  term: string,
  limit?: number,
): Promise<Result> {
  if (!term.trim()) throw new Error("Specify a non-empty literal");
  if (limit !== undefined) {
    // Visit repositories in order so later matches never displace earlier ones.
    const result: Result = { hits: [], missing: [], truncated: false };
    for (const repo of config.repos) {
      const part = await scan(config, repo, term, limit - result.hits.length);
      for (const hit of part.hits) result.hits.push(hit);
      result.missing.push(...part.missing);
      if (part.truncated) return { ...result, truncated: true };
    }
    return result;
  }
  const results = await mapRepositories(config.repos, (repo) =>
    scan(config, repo, term),
  );
  return {
    hits: results.flatMap((r) => r.hits),
    missing: results.flatMap((r) => r.missing),
  };
}
