import { describe, expect, it } from "vitest";
import { checkReleaseBaseline } from "../scripts/check-release-baseline.mjs";

const priorSha = "c64295b655c3e0da2213b1c9fd5648ce2d0453b1";
const releaseSha = "babed615c0998bf9877beac58fdf40d2a3f10cef";
const provenanceType = "https://slsa.dev/provenance/v1";
const mainSource = "git+https://github.com/ts-76/ghq-sector@refs/heads/main";

const pin = { version: "1.4.2", integrity: "sha512-test" };

function npmRegistry(version, sha, uri = mainSource) {
  const latest = {
    name: "ghq-sector",
    version,
    dist: { integrity: pin.integrity },
  };
  const statement = {
    predicateType: provenanceType,
    subject: [{ name: `pkg:npm/ghq-sector@${version}` }],
    predicate: {
      buildDefinition: {
        resolvedDependencies: [{ uri, digest: { gitCommit: sha } }],
      },
    },
  };
  const payload = Buffer.from(JSON.stringify(statement)).toString("base64");
  return async (url) => {
    switch (url) {
      case "https://registry.npmjs.org/ghq-sector/latest":
        return Response.json(latest);
      case `https://registry.npmjs.org/-/npm/v1/attestations/ghq-sector@${version}`:
        return Response.json({
          attestations: [
            {
              predicateType: provenanceType,
              bundle: { dsseEnvelope: { payload } },
            },
          ],
        });
      default:
        throw new Error(`Unexpected npm registry request: ${url}`);
    }
  };
}

describe("published release baseline", () => {
  it("accepts the prior baseline while the next release is still unpublished", async () => {
    // #63 kept the 1.4.1 baseline even with 1.4.2 in the release manifest.
    await expect(
      checkReleaseBaseline(
        priorSha,
        { ...pin, version: "1.4.1" },
        npmRegistry("1.4.1", priorSha),
      ),
    ).resolves.toContain("matches published ghq-sector@1.4.1");
  });

  it("rejects the #63 baseline once npm publishes 1.4.2", async () => {
    await expect(
      checkReleaseBaseline(priorSha, pin, npmRegistry("1.4.2", releaseSha)),
    ).rejects.toThrow(
      `bootstrap-sha ${priorSha} does not match published ghq-sector@1.4.2 source ${releaseSha}`,
    );
  });

  it("accepts the corrected #64 baseline after publication", async () => {
    await expect(
      checkReleaseBaseline(releaseSha, pin, npmRegistry("1.4.2", releaseSha)),
    ).resolves.toContain("matches published ghq-sector@1.4.2");
  });

  it.each([
    { ...pin, version: "1.4.1" },
    { ...pin, integrity: "sha512-other" },
    undefined,
  ])("rejects an outdated or missing Nix pin %j", async (entry) => {
    await expect(
      checkReleaseBaseline(releaseSha, entry, npmRegistry("1.4.2", releaseSha)),
    ).rejects.toThrow("Update nix/package-lock.json");
  });

  it("rejects provenance from a different source ref even if the SHA matches", async () => {
    await expect(
      checkReleaseBaseline(
        releaseSha,
        pin,
        npmRegistry(
          "1.4.2",
          releaseSha,
          "git+https://github.com/ts-76/ghq-sector@refs/heads/other",
        ),
      ),
    ).rejects.toThrow("Invalid npm provenance source for ghq-sector@1.4.2");
  });

  it("reports a registry outage separately from a stale baseline", async () => {
    const request = async () => new Response(null, { status: 503 });
    await expect(
      checkReleaseBaseline(releaseSha, pin, request),
    ).rejects.toThrow("npm registry /ghq-sector/latest returned HTTP 503");
  });
});
