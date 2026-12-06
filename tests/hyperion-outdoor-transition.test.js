import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import request from "supertest";
import { createKernelApp } from "../server/app.js";
import { OUTDOOR_PRESETS, PRINCIPALS_SETTING, assertResolveAllowed } from "../server/machine-principals.js";

function fixture(t) {
  const directory = mkdtempSync(path.join(os.tmpdir(), "kernel-hyperion-transition-"));
  let secret = false;
  const ref = "volt://33333333-3333-4333-8333-333333333333/1";
  const app = createKernelApp({ dataDir: directory, defaultsDir: path.resolve("data/defaults"), distDir: path.join(directory, "none"), accessKey: "operator", sessionSecret: "s".repeat(40), apiToken: "legacy-" + "l".repeat(32), diskPath: directory,
    voltClient: { async resolve(references) { return { values: Object.fromEntries(references.map(value => [value, { value: "https://github.com/psewdon1m-exocortex/neptune", visibility: secret ? "secret" : "plain", revision: 1 }])) }; } },
    serviceStatusFetch: async () => { throw Error("offline fixture"); } });
  t.after(() => { app.locals.kernel.close(); rmSync(directory, { recursive: true, force: true }); });
  const store = app.locals.kernel.store;
  const entries = ["repositories.neptune.url", "repositories.hyperion.url", "repositories.pluto.url", "repositories.volt.url"].map(key => ({ key, value: ref, description: key }));
  store.upsertRegisterEntries(entries, "fixture", { replace: true });
  const token = "retained-neptune-" + "n".repeat(32);
  const principal = { id: "retained_neptune", name: "Retained PC", profile: "outdoor", preset: "neptune-v1", enabled: true,
    allowed_keys: [...OUTDOOR_PRESETS["neptune-v1"]], token_sha256: createHash("sha256").update(token).digest("hex") };
  store.setSetting(PRINCIPALS_SETTING, JSON.stringify([principal]));
  const call = (credential, keys) => request(app).post("/api/v1/outdoor/resolve").set("Authorization", "Bearer " + credential).send({ keys });
  return { app, store, token, principal, call, secret: value => { secret = value; } };
}

test("retained Neptune token resolves the explicit Hyperion repository alias without rewriting identity or Register", async t => {
  const f = fixture(t);
  const before = f.store.getSetting(PRINCIPALS_SETTING);
  const register = JSON.stringify(f.store.listRegisterEntries());
  assert.equal((await f.call(f.token, ["repositories.neptune.url"])).status, 200);
  assert.equal((await f.call(f.token, ["repositories.hyperion.url"])).status, 200);
  assert.equal(f.store.getSetting(PRINCIPALS_SETTING), before);
  assert.equal(JSON.stringify(f.store.listRegisterEntries()), register);
  assert.equal((await f.call(f.token, ["repositories.pluto.url"])).status, 403);
  assert.equal((await f.call(f.token, ["repositories.volt.url"])).status, 403);
});

test("new Hyperion token uses the canonical preset, retains legacy alias and remains revocable", async t => {
  const f = fixture(t); const operator = request.agent(f.app);
  await operator.post("/api/auth/login").send({ access_key: "operator" });
  const created = await operator.post("/api/outdoor-tokens").send({ name: "Hyperion PC", preset: "hyperion-v1" });
  assert.equal(created.status, 201); assert.equal(created.body.preset, "hyperion-v1");
  assert.equal((await f.call(created.body.token, ["repositories.hyperion.url", "repositories.neptune.url"])).status, 200);
  assert.equal((await f.call(created.body.token, ["repositories.pluto.url"])).status, 403);
  await operator.delete(`/api/outdoor-tokens/${created.body.id}`);
  assert.equal((await f.call(created.body.token, ["repositories.hyperion.url"])).status, 401);
});

test("legacy alias does not bypass secret refusal, disabled identity or missing Register data", async t => {
  const f = fixture(t);
  f.secret(true); assert.equal((await f.call(f.token, ["repositories.hyperion.url"])).status, 403);
  f.secret(false);
  f.store.upsertRegisterEntries([{ key: "repositories.neptune.url", value: "volt://33333333-3333-4333-8333-333333333333/1", description: "legacy" }], "fixture", { replace: true });
  assert.notEqual((await f.call(f.token, ["repositories.hyperion.url"])).status, 200);
  f.store.setSetting(PRINCIPALS_SETTING, JSON.stringify([{ ...f.principal, enabled: false }]));
  assert.equal((await f.call(f.token, ["repositories.neptune.url"])).status, 401);
});

test("repository alias is not granted to Pluto or an otherwise restricted generic principal", () => {
  const snapshot = { values: {} };
  for (const principal of [
    { id: "restricted_machine", enabled: true, allowed_keys: ["repositories.neptune.url"] },
    { id: "pluto", enabled: true, profile: "outdoor", preset: "pluto-v1", allowed_keys: [...OUTDOOR_PRESETS["pluto-v1"]] },
  ]) assert.throws(() => assertResolveAllowed({ principal }, ["repositories.hyperion.url"], snapshot), error => error.status === 403);
});
