import { setTimeout } from "node:timers/promises";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { createKernelApp } from "../../server/app.js";
import { schemeReleaseFixture } from "../scheme-release-fixture.js";
import { drawSchemeShape } from "./scheme-canvas";

test("Settings stages, previews, activates and rolls back a signed Scheme release", async ({ page }) => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), "kernel-scheme-ui-"));
  const { schemeReleasePublicKeyHex, schemeReleaseFetch, version, remote } = schemeReleaseFixture();
  const app = createKernelApp({ dataDir, accessKey: "browser-scheme-admin-key", cookieSecure: false,
    sessionSecret: "browser-session-secret-for-scheme-32", apiToken: "browser-machine-token-for-scheme",
    schemeReleasePublicKeyHex, schemeReleaseFetch });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve, reject) => { server.once("listening", resolve); server.once("error", reject); });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing local test server address");
    await page.goto(`http://127.0.0.1:${address.port}/#/settings`);
    await page.getByLabel("Access Key", { exact: true }).fill("browser-scheme-admin-key");
    await page.getByLabel("Access Key", { exact: true }).press("Enter");
    const settings = page.locator("[data-settings-section='topology-editor']");
    await settings.getByRole("button", { name: "Topology Map" }).click();
    const active = settings.getByText("Active Scheme version");
    await expect(active.locator("strong")).not.toHaveText("Loading…");
    const initial = (await active.locator("strong").innerText()).trim();
    expect(remote.calls).toBe(0);
    await settings.getByRole("button", { name: "Check for Scheme updates" }).click();
    await settings.getByRole("button", { name: "Stage Scheme version" }).click();
    const activate = settings.getByRole("button", { name: "Activate Scheme" });
    await expect(activate).toBeDisabled();
    await drawSchemeShape(page, page.frameLocator("iframe[title='Scheme update preview']"), "rectangle");
    await activate.click();
    await page.getByRole("dialog", { name: "Activate Scheme" }).getByRole("button", { name: "Activate", exact: true }).click();
    await expect(active).toContainText(version);

    await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("button", { name: "Topology Map" }).click();
    const map = page.frameLocator("iframe[title='Topology Map Scheme']");
    await drawSchemeShape(page, map, "circle");
    await expect.poll(async () => page.evaluate(async () => {
      const map = await (await fetch("/api/topology")).json();
      return map.project.document.elements[0]?.kind;
    })).toBe("ellipse");
    remote.response = "offline";
    const calls = remote.calls;
    await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("button", { name: "Settings" }).click();
    await settings.getByRole("button", { name: "Topology Map" }).click();
    await settings.getByRole("button", { name: "Roll back Scheme" }).click();
    await page.getByRole("dialog", { name: "Roll back Scheme" }).getByRole("button", { name: "Roll back", exact: true }).click();
    await expect(active).toContainText(initial);
    expect(remote.calls).toBe(calls);
    await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("button", { name: "Topology Map" }).click();
    await expect(map.locator(".react-flow__node")).toHaveCount(1);
  } finally {
    await Promise.race([new Promise<void>((resolve) => server.close(() => resolve())), setTimeout(400)]);
    server.closeAllConnections();
    app.locals.kernel.store.close();
    await rm(dataDir, { recursive: true, force: true });
  }
});
