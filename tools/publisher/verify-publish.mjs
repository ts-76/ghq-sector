import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { test } from "node:test";
import { publishTarball } from "./submit-publish.mjs";

test("the locked publisher publishes the supplied bytes with a scoped token", async (t) => {
  const bytes = Buffer.from("fixture tarball bytes");
  const requests = [];
  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    requests.push({
      method: request.method,
      path: request.url,
      authorization: request.headers.authorization,
      body: JSON.parse(Buffer.concat(chunks)),
    });
    response.writeHead(201, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ ok: true }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const registry = `http://127.0.0.1:${server.address().port}/`;
  const manifest = { name: "ghq-sector", version: "1.4.1" };
  const published = await publishTarball(manifest, bytes, {
    registry,
    token: "fixture-token",
    provenance: false,
  });
  assert.equal(published, "ghq-sector@1.4.1");
  assert.equal(requests.length, 1);
  const [{ method, path, authorization, body }] = requests;
  assert.equal(method, "PUT");
  assert.equal(path, "/ghq-sector");
  assert.equal(authorization, "Bearer fixture-token");
  assert.equal(body["dist-tags"].latest, manifest.version);
  assert.equal(body.access, "public");
  assert.equal(
    body.versions[manifest.version].dist.integrity,
    `sha512-${createHash("sha512").update(bytes).digest("base64")}`,
  );
  assert.deepEqual(
    Buffer.from(body._attachments["ghq-sector-1.4.1.tgz"].data, "base64"),
    bytes,
  );
});
