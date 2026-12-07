import { createHash, createPublicKey, randomUUID, verify } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { validateScheme } from "./scheme-document.js";

const manifestName = "forge-scheme-web.json";
const assetName = `${manifestName}.gz`;
const signatureName = "forge-scheme-web.sig";
const signatureDomain = Buffer.from("forge.scheme-web.v1\0");
const format = "forge-scheme-web-v1";
const versionPattern = /^(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})$/;
function exactTag(tag) {
  return typeof tag === "string" && (tag.startsWith("scheme-v") || tag.startsWith("forge-v"))
    && tag === tag.trim() && versionPattern.test(tag.slice(tag.indexOf("v") + 1));
}
const legacyReleases = new Set(["forge-v0.0.19", "forge-v0.0.21", "forge-v0.0.22"]);
const digestPattern = /^[a-f\d]{64}$/;
const maxAsset = 2 * 1024 * 1024;
const repository = "psewdon1m/forge";
const setting = "scheme_editor_state_v1";
const sha256 = (bytes, encoding = "hex") => createHash("sha256").update(bytes).digest(encoding);
const failure = (message, status = 400) => Object.assign(new Error(message), { status });
const bundledDir = fileURLToPath(new URL("../vendor/forge-scheme/", import.meta.url));
const publicKeyName = "forge-release-public-key.hex";

function updateRelease(tag) {
  return exactTag(tag) && tag !== "scheme-v0.0.0"
    && (tag.startsWith("scheme-v") || legacyReleases.has(tag));
}

function stableRelease(item) {
  return item?.immutable === true && item.draft === false && item.prerelease === false;
}

function keyFromHex(hex) {
  if (!digestPattern.test(hex ?? "")) throw failure("Configure the trusted Forge release public key to check for updates", 503);
  return createPublicKey({ format: "jwk", key: { kty: "OKP", crv: "Ed25519", x: Buffer.from(hex, "hex").toString("base64url") } });
}

function validateManifest(value, tag) {
  if (value?.format !== format || typeof value.version !== "string" || !versionPattern.test(value.version)
    || (tag && value.version === "0.0.0") || (tag?.startsWith("scheme-v") && tag !== `scheme-v${value.version}`) || value.protocol !== 1
    || !Array.isArray(value.documentSchemas) || !value.documentSchemas.includes(1)
    || value.releaseTag !== tag || (tag && !/^[a-f\d]{40}$/.test(value.sourceRevision))
    || value.artifact?.name !== assetName || !digestPattern.test(value.artifact.sha256)
    || !Number.isSafeInteger(value.artifact.size) || value.artifact.size < 1 || value.artifact.size > maxAsset) {
    throw failure("Incompatible Scheme release manifest");
  }
  return { version: value.version, tag, digest: value.artifact.sha256, size: value.artifact.size, protocol: 1 };
}

function unpack(bytes, entry) {
  if (bytes.length !== entry.size || sha256(bytes) !== entry.digest) throw failure("Scheme artifact checksum mismatch");
  const bundle = JSON.parse(gunzipSync(bytes, { maxOutputLength: 4 * 1024 * 1024 }).toString("utf8"));
  if (typeof bundle?.script !== "string" || !bundle.script || /<\/script/i.test(bundle.script)
    || typeof bundle.style !== "string" || /<\/style/i.test(bundle.style)) throw failure("Invalid Scheme browser artifact");
  return bundle;
}

function signedManifest(bytes, signature, publicKey, tag) {
  if (!exactTag(tag) || bytes.length > 8192 || signature.length !== 64
    || !verify(null, Buffer.concat([signatureDomain, bytes]), publicKey, signature)) {
    throw failure("Invalid Forge Scheme release signature", 502);
  }
  return validateManifest(JSON.parse(bytes.toString("utf8")), tag);
}

export function verifySchemePin(directory, tag, publicKeyHex) {
  const manifest = fs.readFileSync(path.join(directory, manifestName));
  const signature = fs.readFileSync(path.join(directory, signatureName));
  const artifact = fs.readFileSync(path.join(directory, assetName));
  const entry = signedManifest(manifest, signature, keyFromHex(publicKeyHex), tag);
  unpack(artifact, entry);
  return { entry, files: { [manifestName]: manifest, [signatureName]: signature, [assetName]: artifact,
    [publicKeyName]: `${publicKeyHex}\n` } };
}

async function download(fetcher, url, limit, asset = false) {
  const signal = AbortSignal.timeout(12_000);
  const options = { redirect: "manual", signal, headers: { Accept: asset ? "application/octet-stream" : "application/vnd.github+json" } };
  let response = await fetcher(url, options);
  if (asset && [301, 302, 303, 307, 308].includes(response.status)) {
    const location = new URL(response.headers.get("location") ?? "", url);
    if (location.protocol !== "https:" || location.username || location.password || location.port
      || !["release-assets.githubusercontent.com", "objects.githubusercontent.com"].includes(location.hostname)) {
      throw failure("Unexpected Forge asset redirect", 502);
    }
    response = await fetcher(location.href, options);
  }
  if (!response.ok || !response.body) throw failure("Forge release source is unavailable", 502);
  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > limit) throw failure("Forge release asset exceeds its size limit", 502);
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  return Buffer.concat(chunks, received);
}

export function createSchemeEditor({ store, dataDir, publicKeyHex = "", fetcher = globalThis.fetch }) {
  const directory = path.join(dataDir, "scheme-editor");
  const manifest = JSON.parse(fs.readFileSync(path.join(bundledDir, manifestName), "utf8"));
  const embeddedKey = manifest.releaseTag ? fs.readFileSync(path.join(bundledDir, publicKeyName), "utf8").trim() : "";
  const initial = manifest.releaseTag ? verifySchemePin(bundledDir, manifest.releaseTag, embeddedKey).entry : validateManifest(manifest, null);
  const initialBytes = fs.readFileSync(path.join(bundledDir, assetName));
  unpack(initialBytes, initial);
  const trustKey = publicKeyHex || embeddedKey;
  const publicKey = trustKey ? keyFromHex(trustKey) : undefined;
  const artifactPath = (entry) => path.join(directory, `${entry.digest}.gz`);
  const readState = () => JSON.parse(store.getSetting(setting) || "null");
  const writeState = (state) => store.setSetting(setting, JSON.stringify(state));
  const readArtifact = (entry) => unpack(fs.readFileSync(artifactPath(entry)), entry);

  function storeArtifact(entry, bytes) {
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    const temporary = path.join(directory, `${randomUUID()}.tmp`);
    try {
      fs.writeFileSync(temporary, bytes, { flag: "wx", mode: 0o600, flush: true });
      fs.renameSync(temporary, artifactPath(entry));
    } finally {
      fs.rmSync(temporary, { force: true });
    }
  }

  store.transaction(() => {
    const state = readState();
    if (!state) {
      storeArtifact(initial, initialBytes);
      writeState({ active: initial, previous: null, staged: null, outcome: null });
    } else if (state.outcome?.status === "running") {
      writeState({ ...state, outcome: { ...state.outcome, status: "error", message: "Staging was interrupted" } });
      store.audit("system", "scheme.stage", "topology", "error", { reason: "interrupted" });
    }
  });
  const status = () => ({ ...readState(), updatesConfigured: Boolean(publicKey) });
  const asset = (tag, name, limit) => download(fetcher, `https://github.com/${repository}/releases/download/${tag}/${name}`, limit, true);

  async function release(tag) {
    if (!publicKey) throw failure("Configure the trusted Forge release public key to check for updates", 503);
    if (!updateRelease(tag)) throw failure("Select an exact Scheme release tag");
    const [bytes, signature] = await Promise.all([asset(tag, manifestName, 8192), asset(tag, signatureName, 64)]);
    return signedManifest(bytes, signature, publicKey, tag);
  }

  async function availableReleases() {
    if (!publicKey) throw failure("Configure the trusted Forge release public key to check for updates", 503);
    const standalone = new Set();
    const legacy = new Set();
    for (let page = 1; page <= 3 && standalone.size < 8; page++) {
      const bytes = await download(fetcher,
        `https://api.github.com/repos/${repository}/releases?per_page=30&page=${page}`, 1024 * 1024);
      const releases = JSON.parse(bytes.toString("utf8"));
      if (!Array.isArray(releases)) throw failure("Invalid Forge release catalog", 502);
      for (const item of releases) {
        if (!stableRelease(item) || !updateRelease(item.tag_name) || !Array.isArray(item.assets)
          || ![manifestName, signatureName, assetName].every((name) => item.assets.some((entry) => entry?.name === name))) continue;
        (item.tag_name.startsWith("scheme-v") ? standalone : legacy).add(item.tag_name);
      }
      if (releases.length < 30) break;
    }
    const tags = [...standalone, ...legacy].slice(0, 8);
    const verified = await Promise.allSettled(tags.map(release));
    const active = readState().active;
    const newer = (version) => version.localeCompare(active.version, "en", { numeric: true }) > 0;
    const unique = new Map();
    for (const result of verified) {
      if (result.status === "fulfilled" && newer(result.value.version) && !unique.has(result.value.version)) {
        unique.set(result.value.version, result.value);
      }
    }
    return { versions: [...unique.values()].sort((a, b) => b.version.localeCompare(a.version, "en", { numeric: true })), rejected: verified.filter((result) => result.status === "rejected").length };
  }

  async function check(actor) {
    try {
      const result = await availableReleases();
      store.audit(actor, "scheme.check", "topology", "success", { found: result.versions.length, rejected: result.rejected });
      return result;
    } catch (error) {
      store.audit(actor, "scheme.check", "topology", "error", { reason: error.message });
      throw error;
    }
  }

  async function stage(tag, digest, actor) {
    if (!updateRelease(tag) || typeof digest !== "string" || !digestPattern.test(digest)) throw failure("Select an exact Forge Scheme release");
    const state = readState();
    if (state.outcome?.status === "running") throw failure("A Scheme operation is already in progress", 409);
    const outcome = { action: "stage", status: "running", tag };
    writeState({ ...state, outcome });
    try {
      const info = JSON.parse((await download(fetcher, `https://api.github.com/repos/${repository}/releases/tags/${tag}`, 256 * 1024)).toString("utf8"));
      if (!stableRelease(info) || info.tag_name !== tag) throw failure("The Forge release is not immutable and stable", 409);
      const entry = await release(tag);
      if (entry.digest !== digest || entry.version.localeCompare(state.active.version, "en", { numeric: true }) <= 0) {
        throw failure("The selected Scheme release changed or is not newer", 409);
      }
      const bytes = await asset(tag, assetName, entry.size);
      unpack(bytes, entry);
      storeArtifact(entry, bytes);
      store.transaction(() => {
        writeState({ ...state, staged: entry, outcome: { ...outcome, status: "ready" } });
        store.audit(actor, "scheme.stage", "topology", "success", entry);
      });
      if (state.staged && ![state.active.digest, state.previous?.digest, entry.digest].includes(state.staged.digest)) {
        try { fs.rmSync(artifactPath(state.staged), { force: true }); } catch { /* A verified but unused file can be cleaned up later. */ }
      }
      return status();
    } catch (error) {
      const message = error.status ? error.message : "Could not prepare the Forge Scheme release";
      store.transaction(() => {
        writeState({ ...state, outcome: { ...outcome, status: "error", message } });
        store.audit(actor, "scheme.stage", "topology", "error", { tag, message });
      });
      throw failure(message, error.status ?? 502);
    }
  }

  function select(action, { digest, activeDigest, preview }, actor) {
    try {
      return store.transaction(() => {
        const state = readState();
        const activating = action === "activate";
        const entry = activating ? state.staged : state.previous;
        if (state.outcome?.status === "running" || !entry || entry.digest !== digest || state.active.digest !== activeDigest) {
          throw failure("Scheme version selection changed. Refresh the settings and try again.", 409);
        }
        if (activating && !validateScheme(preview).document.elements.length) {
          throw failure("Add an element in the Scheme preview before activating");
        }
        readArtifact(entry);
        writeState({ active: entry, previous: state.active, staged: activating ? null : state.staged,
          outcome: { action, status: "success", version: entry.version } });
        store.audit(actor, `scheme.${action}`, "topology", "success", { version: entry.version, digest: entry.digest });
        return status();
      });
    } catch (error) {
      store.audit(actor, `scheme.${action}`, "topology", "error", { reason: error.message });
      throw error;
    }
  }

  function frame(digest) {
    const state = readState();
    const entry = [state.active, state.previous, state.staged].find((item) => item?.digest === digest);
    if (!entry) throw failure("Scheme editor version not found", 404);
    const { script, style } = readArtifact(entry);
    return {
      policy: `sandbox allow-scripts; default-src 'none'; script-src 'sha256-${sha256(script, "base64")}'; style-src 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'`,
      html: `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Scheme editor</title><style>${style}</style><div id="scheme-root"></div><script>${script}</script></html>`,
    };
  }

  return { status, check, stage, select, frame };
}
