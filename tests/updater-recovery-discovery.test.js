import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import request from "supertest";
import { createKernelApp } from "../server/app.js";
import { PRINCIPALS_SETTING } from "../server/machine-principals.js";

const host = "host-1234567890abcdef12345678";
const releaseKeys = ["repositories.updater.url", "repositories.neptune.url", "repositories.gryphon.url", "repositories.wyvern.url", "repositories.window.url"];
const saturnKeys = ["services.saturn.sni", "services.saturn.port"];
const servitorReleaseKey = "repositories.servitor.url";
const hash = token => createHash("sha256").update(token).digest("hex");
const windowMarker = "updater_machine_window_grant_v1_" + host;
const saturnMarker = "updater_machine_saturn_grant_v1_" + host;
const servitorMarker = "servitor_machine_release_grant_v1_" + host;
const sniRef = "volt://11111111-1111-4111-8111-111111111111/1";
const portRef = "volt://22222222-2222-4222-8222-222222222222/1";
const secretRef = "volt://33333333-3333-4333-8333-333333333333/1";

function fixture(t) {
  const directory = mkdtempSync(path.join(os.tmpdir(), "kernel-updater-discovery-"));
  const calls = [];
  const options = { dataDir: directory, defaultsDir: path.resolve("data/defaults"), distDir: path.join(directory, "none"),
    accessKey: "operator", sessionSecret: "s".repeat(40), apiToken: "legacy-" + "l".repeat(32),
    updaterMachineToken: "machine-" + "m".repeat(32), updaterHostID: host, diskPath: directory,
    serviceStatusFetch: async () => { throw new Error("fixture offline"); },
    voltClient: { async resolve(references) {
      calls.push(references);
      return { values: Object.fromEntries(references.map(ref => [ref, { revision: 1,
        value: ref === sniRef ? "saturn.example.test" : ref === portRef ? "443" : "synthetic-secret-canary",
        visibility: ref === secretRef ? "secret" : "plain" }])) };
    } },
  };
  let app = createKernelApp(options);
  t.after(() => { app.locals.kernel.close(); rmSync(directory, { recursive: true, force: true }); });
  app.locals.kernel.store.upsertRegisterEntries([
    { key: saturnKeys[0], value: sniRef, description: "Saturn hostname" },
    { key: saturnKeys[1], value: portRef, description: "Saturn HTTPS port" },
    { key: "services.saturn.auth.service_token", value: secretRef, description: "Not a discovery capability" },
    { key: "repositories.kernel.url", value: secretRef, description: "Not an Updater helper source" },
  ], "test", { replace: true });
  return {
    get app() { return app; },
    options, calls,
    principal() { return JSON.parse(app.locals.kernel.store.getSetting(PRINCIPALS_SETTING))[0]; },
    save(principal) { app.locals.kernel.store.setSetting(PRINCIPALS_SETTING, JSON.stringify(principal ? [principal] : [])); },
    restart() { app.locals.kernel.close(); app = createKernelApp(options); },
    resolve(keys) { return request(app).post("/api/v1/register/resolve").set("Authorization", "Bearer " + options.updaterMachineToken).send({ keys }); },
  };
}

test("bootstrap Updater resolves exactly Saturn discovery and retains denial of other keys", async t => {
  const f = fixture(t);
  assert.deepEqual(f.principal().allowed_keys, [...releaseKeys, ...saturnKeys, servitorReleaseKey]);
  const snapshot = await request(f.app).get("/api/v1/register/snapshot").set("Authorization", "Bearer " + f.options.updaterMachineToken);
  assert.equal(snapshot.status, 200);
  assert.equal(snapshot.body.values.services.saturn.sni, sniRef);
  const resolved = await f.resolve(saturnKeys);
  assert.equal(resolved.status, 200);
  assert.equal(resolved.body.values[saturnKeys[0]].value, "saturn.example.test");
  assert.equal(resolved.body.values[saturnKeys[1]].value, "443");
  assert.deepEqual(f.calls, [[sniRef, portRef]]);
  for (const key of ["services.saturn.auth.service_token", "repositories.kernel.url"]) {
    const denied = await f.resolve([...saturnKeys, key]);
    assert.equal(denied.status, 403);
    assert.equal(denied.body.error.code, "REGISTER_KEY_FORBIDDEN");
    assert.equal(JSON.stringify(denied.body).includes("synthetic-secret-canary"), false);
  }
  assert.equal(f.calls.length, 1, "a rejected batch must never reach Volt");
});

for (const historical of ["four-key-bootstrap", "five-key-bootstrap"]) {
  test(`${historical} gains Saturn discovery once without rotating credentials`, async t => {
    const f = fixture(t);
    const original = f.principal();
    const oldKeys = historical === "four-key-bootstrap" ? releaseKeys.slice(0, 4) : releaseKeys;
    f.save({ ...original, allowed_keys: [...oldKeys] });
    f.app.locals.kernel.store.setSetting(saturnMarker, "");
    f.app.locals.kernel.store.setSetting(servitorMarker, "");
    if (historical === "four-key-bootstrap") f.app.locals.kernel.store.setSetting(windowMarker, "");
    f.restart();
    assert.deepEqual(f.principal(), { ...original, allowed_keys: [...releaseKeys, ...saturnKeys, servitorReleaseKey] });
    assert.equal(f.app.locals.kernel.store.getSetting(saturnMarker), hash(f.options.updaterMachineToken));
    assert.equal((await f.resolve(saturnKeys)).status, 200);
    f.restart();
    assert.deepEqual(f.principal(), { ...original, allowed_keys: [...releaseKeys, ...saturnKeys, servitorReleaseKey] });

    // Later operator revocation remains effective across repeated restarts.
    f.save({ ...f.principal(), allowed_keys: [...releaseKeys] });
    f.restart();
    assert.deepEqual(f.principal().allowed_keys, releaseKeys);
    assert.equal((await f.resolve(saturnKeys)).status, 403);
    f.restart();
    assert.deepEqual(f.principal().allowed_keys, releaseKeys);
  });
}

test("Servitor discovery extends only the original enabled bootstrap grant", async t => {
  const f = fixture(t);
  const standard = { ...f.principal(), allowed_keys: [...releaseKeys, ...saturnKeys] };
  f.save(standard);
  f.app.locals.kernel.store.setSetting(servitorMarker, "");
  assert.equal((await f.resolve([servitorReleaseKey])).status, 403);
  f.restart();
  assert.deepEqual(f.principal(), { ...standard, allowed_keys: [...standard.allowed_keys, servitorReleaseKey] });
  assert.equal(f.app.locals.kernel.store.getSetting(servitorMarker), hash(f.options.updaterMachineToken));
  f.save(standard);
  f.restart();
  assert.deepEqual(f.principal(), standard);
  assert.equal((await f.resolve([servitorReleaseKey])).status, 403);
});

for (const restriction of ["disabled", "narrowed", "custom-expanded", "different-host", "window-revoked"]) {
  test(`Saturn discovery migration preserves ${restriction} host principal`, async t => {
    const f = fixture(t);
    const original = { ...f.principal(), allowed_keys: [...releaseKeys] };
    if (restriction === "disabled") original.enabled = false;
    if (restriction === "narrowed") original.allowed_keys = [releaseKeys[0]];
    if (restriction === "custom-expanded") original.allowed_keys.push("repositories.custom.url");
    if (restriction === "different-host") original.wyvern_enroll = { instance_id: "another-host", host_id: "another-host" };
    if (restriction === "window-revoked") original.allowed_keys = releaseKeys.slice(0, 4);
    f.save(original);
    f.app.locals.kernel.store.setSetting(saturnMarker, "");
    f.restart();
    assert.deepEqual(f.principal(), original);
    assert.equal(f.app.locals.kernel.store.getSetting(saturnMarker), hash(f.options.updaterMachineToken));
    assert.equal((await f.resolve(saturnKeys)).status, restriction === "disabled" ? 401 : 403);
    // Consumed migrations never later widen an operator-chosen standard list.
    f.save({ ...original, enabled: true, allowed_keys: [...releaseKeys], wyvern_enroll: f.principal().wyvern_enroll });
    f.restart();
    assert.deepEqual(f.principal().allowed_keys, releaseKeys);
  });
}

test("Saturn discovery migration preserves deleted identity and rejects token replacement", async t => {
  const f = fixture(t);
  f.save(null);
  f.app.locals.kernel.store.setSetting(saturnMarker, "");
  f.restart();
  assert.equal(f.principal(), undefined);
  assert.equal((await f.resolve(saturnKeys)).status, 401);
  // A failed bootstrap owns a temporary SQLite handle until process exit.
  const drift = spawnSync(process.execPath, ["--input-type=module", "-e", `
    import { createKernelApp } from './server/app.js';
    try { const app = createKernelApp(JSON.parse(process.argv[1])); app.locals.kernel.close(); process.exit(1); }
    catch (error) { process.exit(/explicit migration is required/.test(error.message) ? 0 : 2); }
  `, JSON.stringify({ ...f.options, updaterMachineToken: "replacement-" + "x".repeat(32) })], { encoding: "utf8" });
  assert.equal(drift.status, 0, drift.stderr);
});
