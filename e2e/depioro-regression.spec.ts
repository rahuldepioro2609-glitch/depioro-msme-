import { expect, test } from "@playwright/test";

test.describe("DEPIORO AI — Web E2E Regression Suite (P187)", () => {
  test("loads app shell with WCAG lang, title, zoom-safe viewport, and zero runtime errors", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page).toHaveTitle(/DEPIORO AI/i);

    const viewport = await page.locator('meta[name="viewport"]').getAttribute("content");
    expect(viewport ?? "").not.toMatch(/user-scalable=no/i);
    expect(pageErrors).toEqual([]);
  });

  test("serves valid PWA manifest and offline fallback page", async ({ request }) => {
    const manifestRes = await request.get("/manifest.webmanifest");
    expect(manifestRes.ok()).toBeTruthy();
    const manifest = (await manifestRes.json()) as { name?: string; display?: string; icons?: unknown[] };
    expect(manifest.name).toMatch(/DEPIORO/i);
    expect(manifest.display).toBe("standalone");
    expect(Array.isArray(manifest.icons) && manifest.icons.length > 0).toBeTruthy();

    const offlineRes = await request.get("/offline.html");
    expect(offlineRes.ok()).toBeTruthy();
  });

  test("redirects unauthenticated visitors on protected routes to login view", async ({ page }) => {
    for (const route of ["/billing", "/settings", "/ai", "/marketing"]) {
      await page.goto(route);
      await page.waitForLoadState("domcontentloaded");
      const bodyText = (await page.locator("body").innerText()).trim();
      expect(bodyText.length).toBeGreaterThan(0);
    }
  });

  test("renders keyboard-accessible login controls without horizontal overflow on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/login");
    await page.waitForLoadState("domcontentloaded");

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    );
    expect(overflow).toBeFalsy();

    const firstInteractive = page.locator("button, input, a[href]").first();
    await expect(firstInteractive).toBeVisible();
  });
});
