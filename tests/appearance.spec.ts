import { test, expect } from "@playwright/test";
import { ready } from "./helpers";

type AppearanceWindow = Window & { firstDark?: boolean };

test("appearance is applied before first paint, follows the system and leaves map pixels alone", async ({
  page,
}) => {
  test.setTimeout(240000);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      if (document.body) {
        (window as AppearanceWindow).firstDark =
          document.documentElement.classList.contains("dark");
        observer.disconnect();
      }
    });
    observer.observe(document, { subtree: true, childList: true });
  });
  await ready(page);
  const root = page.locator("html");
  const pick = page.getByLabel("Interface theme");
  const checkPalette = async () => {
    const lowContrast = await root.evaluate((el) => {
      const css = getComputedStyle(el);
      const luminance = (token: string) => {
        let hex = css
          .getPropertyValue("--" + token)
          .trim()
          .slice(1);
        if (hex.length === 3) hex = [...hex].map((c) => c + c).join("");
        const [r, g, b] = [0, 2, 4].map((i) => {
          const x = parseInt(hex.slice(i, i + 2), 16) / 255;
          return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const failed: string[] = [];
      function check(fg: string, bg: string, min: number) {
        const a = luminance(fg),
          b = luminance(bg);
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (!(ratio >= min)) failed.push(fg + " on " + bg + " (" + ratio + ")");
      }
      for (const bg of ["surface", "soft", "tint"]) {
        for (const fg of ["ink", "accent", "muted"]) check(fg, bg, 4.5);
        check("control", bg, 3);
      }
      check("warn", "warnBg", 4.5);
      check("warn", "surface", 4.5);
      return failed;
    });
    expect(lowContrast).toEqual([]);
  };
  const pixel = () =>
    page
      .locator("canvas")
      .evaluate((el) => (el as HTMLCanvasElement).toDataURL());
  const meta = page.locator('meta[name="theme-color"]');
  await expect(pick).toHaveValue("system");
  await checkPalette();
  const firstDark = () =>
    page.evaluate(() => (window as AppearanceWindow).firstDark);
  expect(await firstDark()).toBe(true);
  await expect(meta).toHaveAttribute("content", "#192233");
  await page.getByLabel("Timeline").fill("3");
  await page.evaluate(
    () =>
      new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
  const image = await pixel();
  await pick.selectOption("light");
  await expect(root).not.toHaveClass(/dark/);
  await expect(meta).toHaveAttribute("content", "#ffffff");
  await checkPalette();
  expect((await pixel()) === image).toBe(true);
  await page.reload();
  await expect(pick).toHaveValue("light");
  expect(await firstDark()).toBe(false);
  await page.emulateMedia({ colorScheme: "light" });
  await pick.selectOption("dark");
  await page.reload();
  await expect(pick).toHaveValue("dark");
  expect(await firstDark()).toBe(true);
  await expect(page.getByLabel("Play", { exact: true })).toBeEnabled();
  await page.locator("header .export").click();
  await expect(page.locator("dialog")).toHaveCSS(
    "background-color",
    "rgb(25, 34, 51)",
  );
  await page.getByLabel("Close", { exact: true }).click();
  await pick.selectOption("system");
  await expect(root).not.toHaveClass(/dark/);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(root).toHaveClass(/dark/);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});
