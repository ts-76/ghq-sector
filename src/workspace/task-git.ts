import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);
export async function git(cwd: string, ...args: string[]) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
  );
  const { stdout } = await run(
    "git",
    [
      "--no-optional-locks",
      "-c",
      "core.hooksPath=/dev/null",
      "-c",
      "core.fsmonitor=false",
      ...args,
    ],
    {
      cwd,
      env: { ...env, GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0" },
      timeout: 60000,
      maxBuffer: 8 * 1024 * 1024,
    },
  );
  return stdout.trimEnd();
}
