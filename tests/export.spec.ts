import { execFileSync } from "node:child_process";
import ffprobe from "@ffprobe-installer/ffprobe";
import { expect, test } from "@playwright/test";
import { ready, replaceTrip } from "./helpers";

test("the export dialog checks H.264 support once per selected configuration", async ({
  page,
}) => {
  await ready(page);
  await page.evaluate(() => {
    const checks: string[] = [];
    VideoEncoder.isConfigSupported = async (config) => {
      checks.push(`${config.height}p${config.framerate}`);
      document.body.dataset.checks = checks.join(",");
      return { supported: false, config };
    };
  });
  await page.locator("header .export").click();
  const body = page.locator("body");
  await expect(body).toHaveAttribute("data-checks", "1080p30");
  await page.getByLabel("Resolution").selectOption("2160");
  await expect(body).toHaveAttribute("data-checks", "1080p30,2160p30");
  await page.getByLabel("Frame rate").selectOption("60");
  const expected = "1080p30,2160p30,2160p60";
  await expect(body).toHaveAttribute("data-checks", expected);
  await page.getByText("Download MP4").click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "cannot encode",
  );
  await expect(body).toHaveAttribute("data-checks", expected);
  await expect(page.locator("canvas")).toBeVisible();
});

test("cancel a running export and retry offline with exact 24 fps timing", async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  const downloads: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("download", (file) => downloads.push(file.suggestedFilename()));
  await ready(page);
  await context.setOffline(true);
  await replaceTrip(page, "MAD > MUC");
  await page.locator("header .export").click();
  const dialog = page.getByRole("dialog");
  const start = dialog.getByText("Download MP4");
  const preview = page.locator("canvas");
  const before = await preview.evaluate((el: HTMLCanvasElement) =>
    el.toDataURL(),
  );
  await start.click();
  await expect(preview).toBeHidden();
  await expect(dialog.getByText(/About \d+ s remaining/)).toBeVisible();
  await expect
    .poll(() =>
      dialog
        .locator("progress")
        .evaluate((el) => (el as HTMLProgressElement).value),
    )
    .toBeGreaterThan(0);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(start).toBeEnabled();
  await expect(preview).toBeVisible();
  await expect
    .poll(() => preview.evaluate((el: HTMLCanvasElement) => el.toDataURL()))
    .toBe(before);
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  expect(downloads).toEqual([]);

  await dialog.getByLabel("Resolution").selectOption("360");
  await dialog.getByLabel("Frame rate").selectOption("24");
  await expect(start).toBeEnabled();
  const duration = Number(
    await page.getByLabel("Timeline", { exact: true }).getAttribute("max"),
  );
  const saved = page.waitForEvent("download", { timeout: 120000 });
  await start.click();
  const file = await (await saved).path();
  const { streams, packets, format } = JSON.parse(
    execFileSync(
      ffprobe.path,
      [
        "-v",
        "error",
        "-show_entries",
        "stream=codec_name,width,height,avg_frame_rate:packet=pts_time,flags:format_tags=comment",
        "-of",
        "json",
        file,
      ],
      { encoding: "utf8" },
    ),
  );
  expect(streams).toEqual([
    expect.objectContaining({
      codec_name: "h264",
      width: 640,
      height: 360,
      avg_frame_rate: "24/1",
    }),
  ]);
  expect(packets).toHaveLength(Math.round(duration * 24));
  const times = packets
    .map((p: { pts_time: string }) => Number(p.pts_time))
    .sort((a: number, b: number) => a - b);
  for (let i = 0; i < times.length; i++)
    expect(times[i]).toBeCloseTo(i / 24, 5);
  expect(
    packets.some(
      (p: { pts_time: string; flags: string }) =>
        Number(p.pts_time) === 2 && p.flags.includes("K"),
    ),
  ).toBe(true);
  expect(format.tags.comment).toContain("Natural Earth");
  expect(downloads).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("offline export falls back to the hidden preview when offscreen WebGL is unavailable", async ({
  page,
  context,
}) => {
  await ready(page);
  await context.setOffline(true);
  await replaceTrip(page, "EVE > MAD");
  await page.evaluate(() => {
    const getContext = OffscreenCanvas.prototype.getContext;
    OffscreenCanvas.prototype.getContext = new Proxy(getContext, {
      apply(target, self, args) {
        if (args[0] === "webgl2") throw Error("No offscreen WebGL");
        return Reflect.apply(target, self, args);
      },
    });
  });
  const preview = page.locator("canvas");
  const height = await preview.getAttribute("height");
  await page.locator("header .export").click();
  await page.getByLabel("Resolution").selectOption("360");
  const saved = page.waitForEvent("download");
  await page.getByText("Download MP4").click();
  await expect(preview).toBeHidden();
  await expect(preview).toHaveAttribute("height", "360");
  await saved;
  await expect(preview).toBeVisible();
  await expect(preview).toHaveAttribute("height", height!);
});
