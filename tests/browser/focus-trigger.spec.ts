import { test, expect } from "@playwright/test";
import { useExtensionFixture } from "./extension-fixture";

const fx = useExtensionFixture();

for (const mode of ["One by one", "Many at once"]) {
  test(`${mode} groups KosMore Focus with the native action at desktop and phone widths`, async () => {
    const mass = mode === "Many at once";
    const page = fx.page;
    await page.setViewportSize({ width: 1180, height: 800 });
    await fx.pulsarSettings({ focusAccounts: { fixtureplayer: { enabled: true } } });
    await page.route("https://kosmora.io/fusion", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><style>
          body{margin:0;font:16px system-ui}
          .action-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;
            box-sizing:border-box;margin:16px auto;width:calc(100% - 32px);max-width:1116px;padding:12px 12px 12px 18px}
          .action-bar-info{display:grid;min-width:0}
          .action-bar-info span{font-size:13px}
          .btn-gold{display:flex;align-items:center;gap:8px;flex:none;min-height:44px;min-width:132px;padding:0 22px;text-transform:uppercase}
        </style><main>
          <div class="action-bar ${mass ? "mf-bar" : "fu-bar"}">
            <div class="action-bar-info">${mass ? "<b>Nothing to fuse</b>" : "<b>0 of 2 chosen</b><span>Choose 2 more cards</span>"}</div>
            <button disabled class="btn-gold fu-go" data-testid="${mass ? "mf-check" : "fusion-go"}">
              <svg width="18" height="18"></svg>
              ${mass ? "Check" : "Fuse"}
            </button>
          </div>
        </main>`,
      }),
    );
    await page.goto("https://kosmora.io/fusion");
    await page.evaluate(async () => {
      await (await fetch("/api/me")).json();
    });
    const focus = page.getByRole("button", { name: "Focus", exact: true });
    const submit = page.getByTestId(mass ? "mf-check" : "fusion-go");
    await expect(focus).toBeVisible();
    await focus.locator("svg").click();
    await expect(page.getByRole("dialog", { name: "Family Recommendations" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(focus).toBeFocused();
    await focus.press("Enter");
    await expect(focus).toHaveAttribute("aria-expanded", "true");
    await page.locator(".action-bar-info").click();
    await expect(focus).toHaveAttribute("aria-expanded", "false");
    for (const width of [1180, 481, 441, 390, 375, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(focus.locator("svg")).toBeVisible();
      await expect(focus).toHaveText("Focus");
      const trigger = (await focus.boundingBox())!;
      const action = (await submit.boundingBox())!;
      const gap = action.x - trigger.x - trigger.width;
      expect(gap).toBeGreaterThanOrEqual(6);
      expect(gap).toBeLessThanOrEqual(12);
      expect(trigger.height).toBeGreaterThanOrEqual(44);
      expect(trigger.y).toBe(action.y);
      expect(action.x + action.width).toBeLessThanOrEqual(width);
      expect(
        await page.locator(".action-bar-info").evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBeTruthy();
    }
    await focus.locator("svg").click();
    await expect(focus).toHaveAttribute("aria-expanded", "true");
    await focus.locator("span").click();
    await expect(focus).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(submit).toBeDisabled();
    expect(fx.writeRequests).toBe(0);
  });
}
