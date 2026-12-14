import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { installEditorUi } from "../src/commands/editor-ui.js";
import { prompt } from "../src/shared/prompt.js";
import { makeTempRoot } from "./helpers.js";

vi.mock("../src/shared/prompt.js", () => ({ prompt: vi.fn() }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

async function fixture() {
  const temp = await makeTempRoot();
  const cache = path.join(temp, "cache");
  await mkdir(path.join(temp, "package/assets"), { recursive: true });
  const files: Record<string, string> = {};
  for (const file of ["index.html", "assets/app.js"]) {
    await writeFile(path.join(temp, "package", file), file);
    files[file] = createHash("sha256").update(file).digest("hex");
  }
  const bytes = execFileSync("tar", ["-czf", "-", "package"], { cwd: temp });
  const manifest = {
    version: "2.0.1",
    size: bytes.length,
    integrity: "sha512-" + createHash("sha512").update(bytes).digest("base64"),
    files,
  };
  const request = vi.fn(async () => new Response(new Uint8Array(bytes)));
  vi.stubGlobal("fetch", request);
  vi.mocked(prompt).mockResolvedValue("y");
  return { cache, manifest, request };
}

it("only fetches after explicit consent in an interactive terminal", async () => {
  const { cache, manifest, request } = await fixture();
  await expect(installEditorUi(manifest, cache, false)).rejects.toThrow(
    "interactive terminal",
  );
  expect(prompt).not.toHaveBeenCalled();
  vi.mocked(prompt).mockResolvedValue("N");
  expect(await installEditorUi(manifest, cache, true)).toBeNull();
  expect(request).not.toHaveBeenCalled();
  await expect(readdir(cache)).rejects.toMatchObject({ code: "ENOENT" });
});

it("pins the download, reuses it offline and prompts again for damaged or different versions", async () => {
  const { cache, manifest, request } = await fixture();
  const root = await installEditorUi(manifest, cache, true);
  expect(request).toHaveBeenCalledWith(
    "https://registry.npmjs.org/ghq-sector-ui/-/ghq-sector-ui-2.0.1.tgz",
    expect.anything(),
  );
  expect(root).toBe(path.join(cache, manifest.version));
  expect(await installEditorUi(manifest, cache, false)).toBe(root);
  expect(await installEditorUi(manifest, cache, true)).toBe(root);
  expect(prompt).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledTimes(1);
  await expect(
    installEditorUi({ ...manifest, version: "2.0.2" }, cache, false),
  ).rejects.toThrow("2.0.2");
  const asset = path.join(root!, "assets/app.js");
  await writeFile(asset, "corrupt");
  expect(await installEditorUi(manifest, cache, true)).toBe(root);
  expect(await readFile(asset, "utf8")).toBe("assets/app.js");
  expect(request).toHaveBeenCalledTimes(2);
  expect(await readdir(cache)).toEqual([manifest.version]);
});

it("rejects network failures, oversized or altered data before extraction and allows retry", async () => {
  const { cache, manifest, request } = await fixture();
  request.mockResolvedValueOnce(new Response(null, { status: 404 }));
  await expect(installEditorUi(manifest, cache, true)).rejects.toThrow(
    "HTTP 404",
  );
  await expect(
    installEditorUi({ ...manifest, size: 1 }, cache, true),
  ).rejects.toThrow("size");
  await expect(
    installEditorUi({ ...manifest, integrity: "invalid" }, cache, true),
  ).rejects.toThrow("integrity");
  await expect(readdir(cache)).rejects.toMatchObject({ code: "ENOENT" });
  await expect(
    installEditorUi(
      { ...manifest, files: { "index.html": "bad" } },
      cache,
      true,
    ),
  ).rejects.toThrow("Invalid UI assets");
  expect(await readdir(cache)).toEqual([]);
  await installEditorUi(manifest, cache, true);
  expect(await readdir(cache)).toEqual([manifest.version]);
});
