import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { verifySchemePin } from "../server/scheme-editor.js";

const vendor = fileURLToPath(new URL("../vendor/forge-scheme/", import.meta.url));
const args = process.argv.slice(2);
const publicKey = process.env.KERNEL_SCHEME_RELEASE_PUBLIC_KEY_HEX;
if (args.length === 1 && args[0] === "--verify") {
  const { releaseTag } = JSON.parse(fs.readFileSync(path.join(vendor, "forge-scheme-web.json"), "utf8"));
  if (!releaseTag) throw new Error("Pin a signed Forge Scheme artifact before building a Kernel release");
  if (fs.readFileSync(path.join(vendor, "forge-release-public-key.hex"), "utf8").trim() !== publicKey) {
    throw new Error("Kernel's bundled Forge public key differs from the configured release trust anchor");
  }
  const { entry } = verifySchemePin(vendor, releaseTag, publicKey);
  console.log(`Verified Forge Scheme ${entry.version} (${entry.tag}, ${entry.digest})`);
} else if (args.length === 2) {
  const [directory, releaseTag] = args;
  const { entry, files } = verifySchemePin(directory, releaseTag, publicKey);
  for (const [file, bytes] of Object.entries(files)) fs.writeFileSync(path.join(vendor, file), bytes);
  console.log(`Pinned Forge Scheme ${entry.version} (${entry.tag}, ${entry.digest})`);
} else {
  throw new Error("Usage: node scripts/pin-scheme.mjs RELEASE_DIRECTORY SCHEME_OR_LEGACY_FORGE_TAG, or --verify");
}
