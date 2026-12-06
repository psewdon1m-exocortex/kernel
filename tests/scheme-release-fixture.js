import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";

export function schemeReleaseFixture() {
  const manifestName = "forge-scheme-web.json";
  const assetName = `${manifestName}.gz`;
  const signatureName = "forge-scheme-web.sig";
  const tag = "forge-v1.2.3";
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const schemeReleasePublicKeyHex = Buffer.from(publicKey.export({ format: "jwk" }).x, "base64url").toString("hex");
  const bundled = new URL("../vendor/forge-scheme/", import.meta.url);
  const { version: baseline } = JSON.parse(readFileSync(new URL(manifestName, bundled), "utf8"));
  const [major, minor, patch] = baseline.split(".").map(Number);
  const version = `${major}.${minor}.${patch + 1}`;
  const original = readFileSync(new URL(assetName, bundled));
  const browser = JSON.parse(gunzipSync(original).toString("utf8"));
  const asset = gzipSync(JSON.stringify({ ...browser, style: browser.style + "\n/* candidate */" }));
  const digest = createHash("sha256").update(asset).digest("hex");
  const manifest = { format: "forge-scheme-web-v1", version, protocol: 1, documentSchemas: [1],
    releaseTag: tag, sourceRevision: "a".repeat(40), artifact: { name: assetName, size: asset.length, sha256: digest } };
  const release = { tag_name: tag, draft: false, prerelease: false, immutable: true,
    assets: [assetName, signatureName, manifestName].map((name) => ({ name })) };
  const remote = { response: "valid", calls: 0 };
  const schemeReleaseFetch = async (url) => {
    remote.calls++;
    if (remote.response === "offline") throw new Error("unexpected network access");
    if (url.endsWith("releases?per_page=30")) return Response.json([release]);
    if (url.endsWith(`/releases/tags/${tag}`)) return Response.json(release);
    const bytes = Buffer.from(JSON.stringify(manifest));
    if (url.endsWith(manifestName)) return new Response(bytes);
    if (url.endsWith(signatureName)) return new Response(remote.response === "signature" ? Buffer.alloc(64) :
      sign(null, Buffer.concat([Buffer.from("forge.scheme-web.v1\0"), bytes]), privateKey));
    if (url.endsWith(assetName)) return new Response(remote.response === "digest" ? Buffer.alloc(asset.length) : asset);
    throw new Error(`Unexpected request to ${url}`);
  };
  return { tag, digest, version, remote, schemeReleasePublicKeyHex, schemeReleaseFetch };
}
