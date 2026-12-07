import { expect, type FrameLocator, type Page } from "@playwright/test";

export async function drawSchemeShape(page: Page, frame: FrameLocator, kind: "rectangle" | "circle", x = 50, y = 45) {
  const surface = frame.getByLabel("Scheme canvas", { exact: true });
  await expect(surface).toBeVisible();
  if (await surface.getAttribute("aria-keyshortcuts") === "Tab") {
    await surface.press("Tab");
    const menu = frame.getByRole("menu", { name: "Add object" });
    await menu.getByRole("menuitem", { name: kind === "rectangle" ? "Rectangle" : "Circle", exact: true }).click();
  } else {
    await frame.getByRole("button", { name: `Draw ${kind}`, exact: true }).click();
  }
  const canvas = frame.locator(".react-flow__pane");
  await expect(canvas).toBeVisible();
  await canvas.scrollIntoViewIfNeeded();
  await canvas.hover({ position: { x, y } });
  const area = await canvas.boundingBox();
  if (!area) throw new Error("Scheme canvas is unavailable");
  await page.mouse.move(area.x + x, area.y + y);
  await page.mouse.down();
  await page.mouse.move(area.x + x + 75, area.y + y + 48, { steps: 5 });
  await page.mouse.up();
}
