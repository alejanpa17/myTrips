import { expect, test } from "@playwright/test";
import { ready, replaceTrip } from "./helpers";

test("anti-aliasing follows the saved browser preference in preview and export", async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await ready(page);
  await context.setOffline(true);
  await replaceTrip(page, "MAD > MUC");
  const settings = page.getByLabel("Settings", { exact: true });
  const mode = page.getByLabel("Anti-aliasing", { exact: true });
  const play = page.getByLabel("Play", { exact: true });
  const seek = page.getByLabel("Timeline", { exact: true });
  const samples = () =>
    page.locator("canvas").evaluate((el) => {
      const gl = (el as HTMLCanvasElement).getContext("webgl2")!;
      return gl.getParameter(gl.SAMPLES);
    });
  const original = await samples();
  await seek.fill("0.5");
  await settings.click();
  await expect(mode).toHaveValue("quality");
  await mode.selectOption("fast");
  await page.keyboard.press("Escape");
  await page.locator("header .export").click();
  await expect(mode).toHaveValue("quality");
  await mode.selectOption("fast");
  await page.getByLabel("Resolution").selectOption("360");
  const download = page.getByText("Download MP4");
  await expect(download).toBeEnabled();
  expect(await samples()).toBe(0);
  await expect(seek).toHaveValue("0.5");
  await page.evaluate(() => {
    window.VideoFrame = new Proxy(window.VideoFrame, {
      construct(target, args) {
        const [source] = args;
        if (source instanceof OffscreenCanvas) {
          const gl = source.getContext("webgl2")!;
          const preview = document.querySelector("canvas")!;
          if (
            gl.getParameter(gl.SAMPLES) !== 0 ||
            source.height !== 360 ||
            preview.height === 360 ||
            getComputedStyle(preview).visibility !== "hidden"
          )
            throw Error("Unexpected export canvas");
          document.body.dataset.fastFrame = "yes";
        }
        return Reflect.construct(target, args);
      },
    });
  });
  const saved = page.waitForEvent("download", { timeout: 120000 });
  await download.click();
  await expect(mode).toBeDisabled();
  await saved;
  await expect(page.locator("body")).toHaveAttribute("data-fast-frame", "yes");
  await page.getByText("Done", { exact: true }).click();
  await expect(play).toBeEnabled();
  await expect(seek).toHaveValue("0.5");
  await page.reload();
  await expect(play).toBeEnabled();
  expect(await samples()).toBe(0);
  await settings.click();
  await expect(mode).toHaveValue("fast");
  await mode.selectOption("quality");
  await page.getByText("Save settings").click();
  await expect(play).toBeEnabled();
  expect(await samples()).toBe(original);
  await page.locator("header .export").click();
  await expect(mode).toHaveValue("quality");
  expect(errors).toEqual([]);
});
