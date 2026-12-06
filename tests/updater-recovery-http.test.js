import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createKernelApp } from "../server/app.js";
import { createVoltClient } from "../server/volt-client.js";
import { PRINCIPALS_SETTING } from "../server/machine-principals.js";

const host = "host-1234567890abcdef12345678";
const machineToken = "machine-" + "m".repeat(32);
const saturnKeys = ["services.saturn.sni", "services.saturn.port"];
const releaseKeys = ["repositories.updater.url", "repositories.neptune.url", "repositories.gryphon.url", "repositories.wyvern.url", "repositories.window.url"];
const sniRef = "volt://11111111-1111-4111-8111-111111111111/1";
const portRef = "volt://22222222-2222-4222-8222-222222222222/1";
const secretRef = "volt://33333333-3333-4333-8333-333333333333/1";
const run = promisify(execFile);

async function listen(server, bind = "127.0.0.1") {
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, bind, resolve); });
  return `http://${bind}:${server.address().port}`;
}
async function close(server) {
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}

for (const count of [4, 5]) {
  test(`real HTTP discovery migrates the historical ${count}-key Updater grant and preserves later revocation`, async t => {
    const directory = mkdtempSync(path.join(os.tmpdir(), "kernel-recovery-http-"));
    const voltCalls = [];
    const volt = createServer(async (request, response) => {
      if (request.method !== "POST" || request.url !== "/api/v1/internal/kernel/resolve"
          || request.headers.authorization !== "Bearer synthetic-volt-http-token") {
        response.writeHead(401).end(); return;
      }
      const chunks = []; for await (const chunk of request) chunks.push(chunk);
      const { references } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      voltCalls.push(references);
      response.setHeader("Content-Type", "application/json");
      response.end(JSON.stringify({ schema: "volt.resolve.v1", resolution_revision: "qa-http",
        values: Object.fromEntries(references.map(reference => [reference, { revision: 1,
          value: reference === sniRef ? "saturn.discovered.test" : reference === portRef ? "8443" : "synthetic-private-canary",
          visibility: reference === secretRef ? "secret" : "plain" }])) }));
    });
    const voltUrl = await listen(volt);
    const options = { dataDir: directory, defaultsDir: path.resolve("data/defaults"), distDir: path.join(directory, "none"),
      accessKey: "operator", sessionSecret: "s".repeat(40), apiToken: "legacy-" + "l".repeat(32),
      updaterMachineToken: machineToken, updaterHostID: host, diskPath: directory,
      serviceStatusFetch: async () => { throw new Error("fixture offline"); },
      voltClient: createVoltClient({ baseUrl: voltUrl, token: "synthetic-volt-http-token" }),
    };
    let app = createKernelApp(options);
    const original = JSON.parse(app.locals.kernel.store.getSetting(PRINCIPALS_SETTING))[0];
    app.locals.kernel.store.setSetting(PRINCIPALS_SETTING, JSON.stringify([{ ...original, allowed_keys: releaseKeys.slice(0, count) }]));
    app.locals.kernel.store.setSetting("updater_machine_saturn_grant_v1_" + host, "");
    app.locals.kernel.store.setSetting("servitor_machine_release_grant_v1_" + host, "");
    if (count === 4) app.locals.kernel.store.setSetting("updater_machine_window_grant_v1_" + host, "");
    app.locals.kernel.store.upsertRegisterEntries([
      { key: saturnKeys[0], value: sniRef, description: "Saturn hostname" },
      { key: saturnKeys[1], value: portRef, description: "Saturn HTTPS port" },
      { key: "services.saturn.auth.service_token", value: secretRef, description: "Forbidden secret" },
    ], "fixture", { replace: true });
    // Keep one HTTP listener while swapping the app across durable migrations.
    const server = createServer((request, response) => app(request, response));
    const origin = await listen(server, "0.0.0.0");
    const localOrigin = origin.replace("0.0.0.0", "127.0.0.1");
    t.after(async () => { await close(server); app.locals.kernel.close(); await close(volt); rmSync(directory, { recursive: true, force: true }); });
    const resolve = keys => fetch(localOrigin + "/api/v1/register/resolve", { method: "POST",
      headers: { authorization: "Bearer " + machineToken, "content-type": "application/json" }, body: JSON.stringify({ keys }) });
    const go = async mode => {
      if (!process.env.UPDATER_HTTP_TEST_SOURCE) return;
      const { stdout, stderr } = await run("docker", ["run", "--rm",
        "-v", `${process.env.UPDATER_HTTP_TEST_SOURCE}:/workspace:ro`,
        "-v", "updater-recovery-history-go-cache:/go/pkg/mod", "-v", "updater-recovery-history-build-cache:/root/.cache/go-build",
        "-w", "/workspace", "-e", "UPDATER_KERNEL_HTTP_TEST_URL=" + origin.replace("0.0.0.0", "host.docker.internal"),
        "-e", "UPDATER_KERNEL_HTTP_TEST_MODE=" + mode, "golang:1.26.9-bookworm",
        "go", "test", "-tags=kernelintegration", "-run", "^TestActualKernelRecoveryDiscoveryHTTP$", "-count=1", "-v", "./internal/hostrecovery"],
      { timeout: 60_000, maxBuffer: 1024 * 1024 }).catch(error => {
        console.error(error.stdout, error.stderr); throw error;
      });
      t.diagnostic(mode + "\n" + stdout + stderr);
    };
    assert.equal((await resolve(saturnKeys)).status, 403); await go("denied");
    assert.equal(voltCalls.length, 0, "denial must not resolve any Volt value");
    app.locals.kernel.close(); app = createKernelApp(options);
    assert.deepEqual(JSON.parse(app.locals.kernel.store.getSetting(PRINCIPALS_SETTING))[0], original,
      "migration preserves the token and adds only the standard discovery keys");
    const resolved = await resolve(saturnKeys); assert.equal(resolved.status, 200);
    const body = await resolved.json();
    assert.equal(body.values[saturnKeys[0]].value, "saturn.discovered.test");
    assert.equal(body.values[saturnKeys[1]].value, "8443");
    await go("discovered");
    assert.ok(voltCalls.length > 0);
    assert.ok(voltCalls.every(references => references.length === 2 && references.includes(sniRef) && references.includes(portRef)));
    const beforeDenied = voltCalls.length;
    const denied = await resolve([...saturnKeys, "services.saturn.auth.service_token"]);
    assert.equal(denied.status, 403); assert.equal((await denied.text()).includes("synthetic-private-canary"), false);
    assert.equal(voltCalls.length, beforeDenied);
    app.locals.kernel.store.setSetting(PRINCIPALS_SETTING, JSON.stringify([{ ...original, allowed_keys: releaseKeys }]));
    app.locals.kernel.close(); app = createKernelApp(options);
    assert.equal((await resolve(saturnKeys)).status, 403); await go("denied");
    assert.equal(voltCalls.length, beforeDenied, "later revocation remains effective after restart");
  });
}
