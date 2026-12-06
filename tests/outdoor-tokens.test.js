import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import request from "supertest";
import { createKernelApp } from "../server/app.js";
import { OUTDOOR_KEYS, PRINCIPALS_SETTING } from "../server/machine-principals.js";

test("outdoor discovery denies internal endpoints, secrets, rotation reuse and revoked credentials", async t => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "kernel-outdoor-"));
  let secret = false;
  const ref = "volt://33333333-3333-4333-8333-333333333333/1";
  const app = createKernelApp({ dataDir: directory, defaultsDir: path.resolve("data/defaults"), distDir: path.join(directory, "none"), accessKey: "operator", sessionSecret: "s".repeat(40), apiToken: "legacy-" + "a".repeat(32), diskPath: directory, voltClient: { async resolve(references) { return { schema: "volt.resolve.v1", resolution_revision: "v1", values: Object.fromEntries(references.map(value => [value, { value: "saturn.example.org", visibility: secret ? "secret" : "plain", revision: 1 }])) }; } }, serviceStatusFetch: async () => { throw Error("offline fixture"); } });
  t.after(() => { app.locals.kernel.close(); rmSync(directory, { recursive: true, force: true }); });
  app.locals.kernel.store.upsertRegisterEntries([
    { key: "services.saturn.sni", value: ref, description: "Saturn" },
    { key: "services.saturn.port", value: ref, description: "Saturn port" },
    { key: "services.saturn.paths.sync", value: ref, description: "Saturn sync" },
    { key: "services.saturn.paths.sync_preferences", value: ref, description: "Saturn preferences" },
    { key: "repositories.pluto.url", value: ref, description: "Pluto" },
    { key: "repositories.neptune.url", value: ref, description: "Neptune" },
    { key: "repositories.volt.url", value: ref, description: "Forbidden alias" },
  ], "test", { replace: true });
  const legacyOutdoor = "legacy-outdoor-" + "z".repeat(32);
  app.locals.kernel.store.setSetting(PRINCIPALS_SETTING, JSON.stringify([{ id: "legacy_pluto", name: "Existing Pluto", profile: "outdoor", enabled: true,
    allowed_keys: [...OUTDOOR_KEYS], token_sha256: createHash("sha256").update(legacyOutdoor).digest("hex") }]));
  const operator = request.agent(app);
  await operator.post("/api/auth/login").send({ access_key: "operator" });
  assert.equal((await request(app).post("/api/outdoor-tokens").send({ name: "Server" })).status, 401);
  const created = await operator.post("/api/outdoor-tokens").send({ name: "External config host" });
  assert.equal(created.status, 201);
  assert.equal(created.body.preset, "pluto-v1");
  const { token, id } = created.body;
  const resolve = (credential, keys) => request(app).post("/api/v1/register/resolve").set("Authorization", "Bearer " + credential).send({ keys });
  const outdoorResolve = (credential, keys) => request(app).post("/api/v1/outdoor/resolve").set("Authorization", "Bearer " + credential).send({ keys });
  assert.equal((await resolve(legacyOutdoor, ["repositories.pluto.url"])).status, 200);
  assert.equal((await outdoorResolve(legacyOutdoor, ["repositories.pluto.url"])).status, 200);
  assert.equal((await resolve(token, ["services.saturn.sni"])).status, 200);
  assert.equal((await outdoorResolve("legacy-" + "a".repeat(32), ["services.saturn.sni"])).status, 403);
  assert.equal((await operator.post("/api/v1/outdoor/resolve").send({ keys: ["services.saturn.sni"] })).status, 403);
  assert.equal((await outdoorResolve(token, ["repositories.neptune.url"])).status, 403);
  assert.equal((await resolve(token, ["repositories.volt.url"])).status, 403);
  for (const endpoint of ["register/snapshot", "register/sections/services", "register/resolve?key=services.saturn.sni", "constitution/raw", "constitution/snapshot", "constitution/meta"]) assert.equal((await request(app).get("/api/v1/" + endpoint).set("Authorization", "Bearer " + token)).status, 403);
  assert.equal((await request(app).get("/api/outdoor-tokens").set("Authorization", "Bearer " + token)).status, 403);
  secret = true;
  assert.equal((await resolve(token, ["services.saturn.sni"])).status, 403);
  assert.equal((await outdoorResolve(token, ["services.saturn.sni"])).status, 403);
  secret = false;
  assert.equal(JSON.stringify((await operator.get("/api/outdoor-tokens")).body).includes(token), false);
  assert.equal(JSON.stringify(app.locals.kernel.store.exportBackup()).includes(token), false);
  const rotated = await operator.post(`/api/outdoor-tokens/${id}/rotate`).send({});
  assert.equal(rotated.status, 200);
  assert.equal(rotated.body.preset, "pluto-v1");
  assert.equal((await resolve(token, ["services.saturn.sni"])).status, 401);
  assert.equal((await resolve(rotated.body.token, ["services.saturn.sni"])).status, 200);
  await operator.delete(`/api/outdoor-tokens/${id}`);
  assert.equal((await resolve(rotated.body.token, ["services.saturn.sni"])).status, 401);
  assert.equal((await operator.post(`/api/outdoor-tokens/${id}/rotate`).send({})).status, 409);
});

test("Neptune preset resolves only Windows synchronization discovery through the outdoor endpoint", async t => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "kernel-neptune-outdoor-"));
  const ref = "volt://33333333-3333-4333-8333-333333333333/1";
  const app = createKernelApp({ dataDir: directory, defaultsDir: path.resolve("data/defaults"), distDir: path.join(directory, "none"), accessKey: "operator", sessionSecret: "s".repeat(40), apiToken: "service-" + "a".repeat(32), diskPath: directory, voltClient: { async resolve(references) { return { schema: "volt.resolve.v1", resolution_revision: "v1", values: Object.fromEntries(references.map(value => [value, { value: "plain", visibility: "plain", revision: 1 }])) }; } }, serviceStatusFetch: async () => { throw Error("offline fixture"); } });
  t.after(() => { app.locals.kernel.close(); rmSync(directory, { recursive: true, force: true }); });
  app.locals.kernel.store.upsertRegisterEntries([
    ...["services.saturn.sni", "services.saturn.port", "services.saturn.paths.sync", "services.saturn.paths.sync_preferences", "repositories.neptune.url"].map(key => ({ key, value: ref, description: key })),
    { key: "repositories.pluto.url", value: ref, description: "Pluto" },
  ], "test", { replace: true });
  const operator = request.agent(app); await operator.post("/api/auth/login").send({ access_key: "operator" });
  assert.equal((await operator.post("/api/outdoor-tokens").send({ name: "Invalid", preset: "admin-v1" })).status, 400);
  const created = await operator.post("/api/outdoor-tokens").send({ name: "Windows PC", preset: "neptune-v1" });
  assert.equal(created.status, 201); assert.equal(created.body.preset, "neptune-v1");
  const call = (keys, extra = {}) => request(app).post("/api/v1/outdoor/resolve").set("Authorization", "Bearer " + created.body.token).send({ keys, ...extra });
  assert.equal((await call(["services.saturn.paths.sync", "repositories.neptune.url"])).status, 200);
  assert.equal((await call(["repositories.pluto.url"])).status, 403);
  assert.equal((await call(["services.saturn.sni"], { expected_register_revision: "stale" })).status, 409);
  const rotated = await operator.post(`/api/outdoor-tokens/${created.body.id}/rotate`).send({});
  assert.equal(rotated.status, 200); assert.equal(rotated.body.preset, "neptune-v1");
  assert.equal((await call(["services.saturn.sni"])).status, 401);
  assert.equal((await request(app).post("/api/v1/outdoor/resolve").set("Authorization", "Bearer " + rotated.body.token).send({ keys: ["services.saturn.sni"] })).status, 200);
  const listed = await operator.get("/api/outdoor-tokens");
  assert.deepEqual(listed.body.presets.map(item => item.id), ["pluto-v1", "neptune-v1", "hyperion-v1"]);
  assert.equal(listed.body.tokens.find(item => item.id === created.body.id).preset, "neptune-v1");
  assert.equal(JSON.stringify(listed.body).includes(rotated.body.token), false);
  assert.equal(JSON.stringify(listed.body).includes("allowed_keys"), false);
});
