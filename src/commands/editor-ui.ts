import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { access, mkdir, mkdtemp, readFile, rename, rm } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isNodeErrorCode } from "../shared/node-error.js";
import { prompt } from "../shared/prompt.js";

interface UiManifest {
  version: string;
  integrity: string;
  size: number;
  files: Record<string, string>;
}

async function validAssets(root: string, manifest: UiManifest) {
  try {
    for (const [file, hash] of Object.entries(manifest.files)) {
      const data = await readFile(path.join(root, file));
      if (createHash("sha256").update(data).digest("hex") !== hash)
        return false;
    }
    return true;
  } catch (error) {
    if (isNodeErrorCode(error, "ENOENT")) return false;
    throw error;
  }
}

async function download(manifest: UiManifest) {
  const url = `https://registry.npmjs.org/ghq-sector-ui/-/ghq-sector-ui-${manifest.version}.tgz`;
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok || !response.body)
    throw new Error(`UI download failed: HTTP ${response.status}`);
  const data = Buffer.alloc(manifest.size);
  let offset = 0;
  for await (const chunk of response.body) {
    if (offset + chunk.length > data.length)
      throw new Error("Unexpected UI download size");
    data.set(chunk, offset);
    offset += chunk.length;
  }
  if (
    offset !== data.length ||
    "sha512-" + createHash("sha512").update(data).digest("base64") !==
      manifest.integrity
  )
    throw new Error("UI package integrity check failed");
  return data;
}

export async function installEditorUi(
  manifest: UiManifest,
  cache: string,
  interactive: boolean,
) {
  const root = path.join(cache, manifest.version);
  if (await validAssets(root, manifest)) return root;
  const spec = `ghq-sector-ui@${manifest.version}`;
  if (!interactive)
    throw new Error(
      `${spec} is not cached. Run gsec edit in an interactive terminal to approve the download.`,
    );
  const answer = await prompt(
    `Download and cache ${spec} from registry.npmjs.org? (y/n)`,
    "N",
  );
  if (!["y", "yes"].includes(answer.toLowerCase())) return null;

  const bytes = await download(manifest).catch((error: unknown) => {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Could not download ${spec}: ${reason}. Retry with gsec edit.`,
      { cause: error },
    );
  });
  await mkdir(cache, { recursive: true, mode: 0o700 });
  const temp = await mkdtemp(path.join(cache, ".install-"));
  try {
    // Only extract the exact archive pinned by this CLI build. Never run package scripts.
    const staging = path.join(temp, "ui");
    await mkdir(staging);
    execFileSync(
      "tar",
      [
        "-xzf",
        "-",
        "--strip-components=1",
        "-C",
        staging,
        ...Object.keys(manifest.files).map((f) => "package/" + f),
      ],
      { input: bytes },
    );
    if (!(await validAssets(staging, manifest)))
      throw new Error("Invalid UI assets");
    if (await validAssets(root, manifest)) return root;
    try {
      await rename(root, path.join(temp, "previous"));
    } catch (error) {
      if (!isNodeErrorCode(error, "ENOENT")) throw error;
    }
    try {
      await rename(staging, root);
    } catch (error) {
      if (!(await validAssets(root, manifest))) throw error;
    }
    return root;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

export async function ensureEditorUi() {
  if (import.meta.url.endsWith(".ts")) {
    const local = fileURLToPath(new URL("../../ui/dist/", import.meta.url));
    try {
      await access(path.join(local, "index.html"));
    } catch (error) {
      if (isNodeErrorCode(error, "ENOENT"))
        throw new Error("Run bun run build-ui before editing from source.");
      throw error;
    }
    return local;
  }
  const manifest = JSON.parse(
    await readFile(new URL("./ui.json", import.meta.url), "utf8"),
  );
  const base = process.env.XDG_CACHE_HOME;
  const cache = path.join(
    base && path.isAbsolute(base) ? base : path.join(homedir(), ".cache"),
    "ghq-sector",
    "ui",
  );
  return installEditorUi(
    manifest,
    cache,
    Boolean(process.stdin.isTTY && process.stdout.isTTY),
  );
}
