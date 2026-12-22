import { execFileSync } from "node:child_process";
import ffprobe from "@ffprobe-installer/ffprobe";
import { expect, test } from "@playwright/test";
import { ready, replaceTrip } from "./helpers";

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
  await start.click();
  await expect
    .poll(() =>
      dialog
        .locator("progress")
        .evaluate((el) => (el as HTMLProgressElement).value),
    )
    .toBeGreaterThan(0);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(start).toBeEnabled();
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
