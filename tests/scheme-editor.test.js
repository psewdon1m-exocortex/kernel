import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import request from "supertest";
import { createKernelApp } from "../server/app.js";
import { emptyScheme } from "../server/scheme-document.js";
import { verifySchemePin } from "../server/scheme-editor.js";
import { KernelStore } from "../server/store.js";
import { schemeReleaseFixture } from "./scheme-release-fixture.js";

const base = "/api/topology/editor";
const key = "test-access-key-for-scheme";
const passwordHash = "unused-test-password-hash";
const defaultsDir = path.resolve("data/defaults");
const rectangle = () => ({ id: randomUUID(), kind: "rectangle", position: { x: 0, y: 0 }, width: 100, height: 40, text: "Saved shape" });

test("the Kernel release pin requires the exact signed Scheme artifact and accepts legacy pins", async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "kernel-scheme-pin-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  for (const legacy of [false, true]) {
    const { tag, digest, remote, schemeReleasePublicKeyHex, schemeReleaseFetch } = schemeReleaseFixture({ legacy });
    const copy = async (name) => {
      const response = await schemeReleaseFetch(`https://github.com/psewdon1m/forge/releases/download/${tag}/${name}`);
      fs.writeFileSync(path.join(directory, name), Buffer.from(await response.arrayBuffer()));
    };
    for (const name of ["forge-scheme-web.json", "forge-scheme-web.json.gz", "forge-scheme-web.sig"]) await copy(name);
    assert.equal(verifySchemePin(directory, tag, schemeReleasePublicKeyHex).entry.digest, digest);
    assert.throws(() => verifySchemePin(directory, "forge-v1.2.4", schemeReleasePublicKeyHex), /manifest/i);
    assert.throws(() => verifySchemePin(directory, tag, schemeReleaseFixture().schemeReleasePublicKeyHex), /signature/i);
    if (legacy) continue;
    remote.response = "version";
    await copy("forge-scheme-web.json");
    await copy("forge-scheme-web.sig");
    assert.throws(() => verifySchemePin(directory, tag, schemeReleasePublicKeyHex), /manifest/i);
  }
});

test("manual Scheme staging verifies releases and rolls back offline after a restart", async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "kernel-scheme-test-"));
  const { tag, digest, remote, schemeReleasePublicKeyHex, schemeReleaseFetch } = schemeReleaseFixture();
  remote.response = "signature";
  let app;
  t.after(() => { app?.locals.kernel.store.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const open = async () => {
    app = createKernelApp({ dataDir, defaultsDir, accessKey: key,
      sessionSecret: "test-session-secret-for-scheme-at-least-32", apiToken: "test-machine-token-for-scheme",
      schemeReleasePublicKeyHex, schemeReleaseFetch });
    const agent = request.agent(app);
    assert.equal((await agent.post("/api/auth/login").send({ access_key: key })).status, 200);
    return agent;
  };
  let agent = await open();
  const original = (await agent.get(base)).body.active;
  assert.equal(remote.calls, 0);
  assert.equal((await request(app).post(`${base}/check`)).status, 401);
  const frame = await agent.get(`${base}/frame/${original.digest}`);
  assert.equal(frame.status, 200);
  assert.match(frame.headers["content-security-policy"], /sandbox allow-scripts; default-src 'none'/);
  assert.deepEqual((await agent.post(`${base}/check`)).body, { versions: [], rejected: 1 });
  assert.equal((await agent.post(`${base}/stage`).send({ tag, digest })).status, 502);
  remote.response = "digest";
  assert.equal((await agent.post(`${base}/stage`).send({ tag, digest })).status, 400);
  remote.response = "protocol";
  assert.equal((await agent.post(`${base}/stage`).send({ tag, digest })).status, 400);
  assert.equal((await agent.get(base)).body.active.digest, original.digest);
  remote.response = "unavailable";
  assert.equal((await agent.post(`${base}/stage`).send({ tag, digest })).status, 502);
  const store = app.locals.kernel.store;
  const editor = JSON.parse(store.getSetting("scheme_editor_state_v1"));
  store.setSetting("scheme_editor_state_v1", JSON.stringify({ ...editor, outcome: { action: "stage", status: "running", tag } }));
  store.close();
  agent = await open();
  assert.equal((await agent.get(base)).body.outcome.message, "Staging was interrupted");
  assert.equal((await agent.get(base)).body.active.digest, original.digest);
  remote.response = "valid";
  const stable = remote.release;
  remote.release = { ...stable, prerelease: true };
  assert.equal((await agent.post(`${base}/stage`).send({ tag, digest })).status, 409);
  remote.release = stable;
  assert.equal((await agent.post(`${base}/stage`).send({ tag: "forge-v0.0.23", digest })).status, 400);
  remote.catalog = [...Array.from({ length: 30 }, (_, i) => ({ ...stable, tag_name: `forge-v1.0.${i}` })), stable];
  assert.equal((await agent.post(`${base}/check`)).body.versions[0].digest, digest);
  const staged = await agent.post(`${base}/stage`).send({ tag, digest });
  assert.equal(staged.body.staged.digest, digest);
  assert.equal(staged.body.active.digest, original.digest);

  const preview = emptyScheme();
  const selection = { digest, activeDigest: original.digest };
  assert.equal((await agent.post(`${base}/activate`).send({ ...selection, preview })).status, 400);
  preview.document.elements.push(rectangle());
  const activated = await agent.post(`${base}/activate`).send({ ...selection, preview });
  assert.equal(activated.body.active.digest, digest);
  assert.equal(activated.body.previous.digest, original.digest);
  const map = (await agent.get("/api/topology")).body;
  assert.deepEqual(map.project, emptyScheme());
  map.project.document.elements.push(rectangle());
  assert.equal((await agent.put("/api/topology").send({ project: map.project, baseRevision: map.revision, editorDigest: original.digest })).status, 409);
  const saved = (await agent.put("/api/topology").send({ project: map.project, baseRevision: map.revision, editorDigest: digest })).body;
  remote.response = "offline";
  const before = remote.calls;
  app.locals.kernel.store.close();
  agent = await open();
  const rolledBack = await agent.post(`${base}/rollback`).send({ digest: original.digest, activeDigest: digest });
  assert.equal(rolledBack.body.active.digest, original.digest);
  assert.equal(remote.calls, before);
  const reopened = (await agent.get("/api/topology")).body;
  assert.equal(reopened.revision, saved.revision);
  assert.deepEqual(reopened.project, map.project);
});

test("a legacy-only database opens a blank Scheme and keeps the Excalidraw revision in backups", (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "kernel-legacy-topology-"));
  let store = new KernelStore({ dataDir, defaultsDir, initialPasswordHash: passwordHash });
  t.after(() => { store.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const legacy = { type: "excalidraw", version: 2, elements: [{ id: "legacy" }], appState: {}, files: {} };
  store.db.exec("DELETE FROM topology_revisions");
  store.saveTopology(legacy, "operator");
  const archived = store.db.prepare("SELECT revision, project_json FROM topology_revisions").get();
  store.close();
  store = new KernelStore({ dataDir, defaultsDir, initialPasswordHash: passwordHash });
  assert.deepEqual(store.getTopology().project, emptyScheme());
  assert.equal(store.listTopologyVersions().length, 1);
  assert.equal(store.restoreTopology(archived.revision, "operator"), null);
  const backup = store.exportBackup();
  assert.equal(backup.authoritative.tables.topology_revisions.find((row) => row.revision === archived.revision).project_json,
    archived.project_json);
});
