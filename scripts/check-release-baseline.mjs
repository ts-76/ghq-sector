import { readFile } from "node:fs/promises";

const registry = "https://registry.npmjs.org";
const packageName = "ghq-sector";
const provenanceType = "https://slsa.dev/provenance/v1";
const source = "git+https://github.com/ts-76/ghq-sector@refs/heads/main";
const commitSha = /^[a-f0-9]{40}$/;

async function registryJson(path, request) {
  const response = await request(`${registry}${path}`, {
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`npm registry ${path} returned HTTP ${response.status}`);
  }
  return response.json();
}

export async function checkReleaseBaseline(
  bootstrapSha,
  nixPin,
  request = fetch,
) {
  if (typeof bootstrapSha !== "string" || !commitSha.test(bootstrapSha)) {
    throw new Error("release-please-config.json needs a valid bootstrap-sha");
  }

  const latest = await registryJson(`/${packageName}/latest`, request);
  if (latest?.name !== packageName || typeof latest.version !== "string") {
    throw new Error(`Invalid npm latest metadata for ${packageName}`);
  }
  const release = `${packageName}@${latest.version}`;
  const path = `/-/npm/v1/attestations/${packageName}@${encodeURIComponent(latest.version)}`;
  const { attestations } = await registryJson(path, request);
  const provenance = attestations?.find(
    ({ predicateType }) => predicateType === provenanceType,
  );
  const payload = provenance?.bundle?.dsseEnvelope?.payload;
  if (!payload) {
    throw new Error(`npm provenance unavailable for ${release}`);
  }

  const statement = JSON.parse(Buffer.from(payload, "base64").toString("utf8"));
  const publishedSha =
    statement.predicate?.buildDefinition?.resolvedDependencies?.find(
      ({ uri }) => uri === source,
    )?.digest?.gitCommit;
  if (
    statement.predicateType !== provenanceType ||
    !statement.subject?.some(({ name }) => name === `pkg:npm/${release}`) ||
    typeof publishedSha !== "string" ||
    !commitSha.test(publishedSha)
  ) {
    throw new Error(`Invalid npm provenance source for ${release}`);
  }

  if (bootstrapSha !== publishedSha) {
    throw new Error(
      `bootstrap-sha ${bootstrapSha} does not match published ${release} source ${publishedSha}. ` +
        `Update release-please-config.json to the published source SHA.`,
    );
  }
  if (
    nixPin?.version !== latest.version ||
    !latest.dist?.integrity ||
    nixPin.integrity !== latest.dist.integrity
  ) {
    throw new Error(
      `Update nix/package-lock.json to the published version and integrity of ${release}.`,
    );
  }
  return `bootstrap-sha ${bootstrapSha} matches published ${release}.`;
}

if (import.meta.main) {
  const config = JSON.parse(
    await readFile("release-please-config.json", "utf8"),
  );
  const lock = JSON.parse(await readFile("nix/package-lock.json", "utf8"));
  try {
    console.log(
      await checkReleaseBaseline(
        config["bootstrap-sha"],
        lock.packages["node_modules/ghq-sector"],
      ),
    );
  } catch (error) {
    console.error(`Release baseline check failed: ${error.message}`);
    process.exitCode = 1;
  }
}
