import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";

export function schemeReleaseFixture({ legacy = false, candidateDir = legacy ? undefined : process.env.KERNEL_SCHEME_CANDIDATE_DIR } = {}) {
  const manifestName = "forge-scheme-web.json";
  const assetName = `${manifestName}.gz`;
  const signatureName = "forge-scheme-web.sig";
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const schemeReleasePublicKeyHex = Buffer.from(publicKey.export({ format: "jwk" }).x, "base64url").toString("hex");
  const bundled = new URL("../vendor/forge-scheme/", import.meta.url);
  const { version: baseline } = JSON.parse(readFileSync(new URL(manifestName, bundled), "utf8"));
  const [major, minor, patch] = baseline.split(".").map(Number);
  const candidateManifest = candidateDir && readFileSync(path.join(candidateDir, manifestName));
  const candidate = candidateManifest && JSON.parse(candidateManifest.toString("utf8"));
  const version = candidate?.version ?? `${major}.${minor}.${patch + 1}`;
  const tag = legacy ? "forge-v0.0.22" : `scheme-v${version}`;
  const original = readFileSync(new URL(assetName, bundled));
  const browser = JSON.parse(gunzipSync(original).toString("utf8"));
  const asset = candidateDir ? readFileSync(path.join(candidateDir, assetName))
    : gzipSync(JSON.stringify({ ...browser, style: browser.style + "\n/* candidate */" }));
  const digest = createHash("sha256").update(asset).digest("hex");
  const manifest = candidate || { format: "forge-scheme-web-v1", version, protocol: 1, documentSchemas: [1],
    releaseTag: tag, sourceRevision: "a".repeat(40), artifact: { name: assetName, size: asset.length, sha256: digest } };
  const release = { tag_name: tag, draft: false, prerelease: false, immutable: true,
    assets: [assetName, signatureName, manifestName].map((name) => ({ name })) };
  const remote = { response: "valid", calls: 0, catalog: [release], release };
  const schemeReleaseFetch = async (url) => {
    remote.calls++;
    if (remote.response === "offline") throw new Error("unexpected network access");
    if (remote.response === "unavailable") return new Response(null, { status: 503 });
    if (url.includes("/releases?")) {
      const page = Number(new URL(url).searchParams.get("page"));
      return Response.json(remote.catalog.slice((page - 1) * 30, page * 30));
    }
    if (url.endsWith(`/releases/tags/${tag}`)) return Response.json(remote.release);
    const overrides = remote.response === "protocol" ? { protocol: 999 }
      : remote.response === "version" ? { version: "999.0.0" } : null;
    const bytes = overrides ? Buffer.from(JSON.stringify({ ...manifest, ...overrides }))
      : candidateManifest || Buffer.from(JSON.stringify(manifest));
    if (url.endsWith(manifestName)) return new Response(bytes);
    if (url.endsWith(signatureName)) return new Response(remote.response === "signature" ? Buffer.alloc(64) :
      sign(null, Buffer.concat([Buffer.from("forge.scheme-web.v1\0"), bytes]), privateKey));
    if (url.endsWith(assetName)) return new Response(remote.response === "digest" ? Buffer.alloc(asset.length) : asset);
    throw new Error(`Unexpected request to ${url}`);
  };
  return { tag, digest, version, remote, schemeReleasePublicKeyHex, schemeReleaseFetch };
}
