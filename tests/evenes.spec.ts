import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import ffprobe from "@ffprobe-installer/ffprobe";
import { ready, replaceTrip } from "./helpers";

for (const aspect of ["16:9", "9:16"]) {
  test(`Evenes → Madrid → Munich offline flight, ${aspect}`, async ({
    page,
    context,
  }) => {
    test.setTimeout(600_000);
    await ready(page);
    await context.setOffline(true);
    await replaceTrip(page, "EVE > MAD > MUC");

    await expect(page.locator(".city b")).toHaveText([
      "Evenes",
      "Madrid",
      "Munich",
    ]);
    await expect(page.locator(".city em")).toHaveText(["EVE", "MAD", "MUC"]);
    await expect(page.locator(".segment button")).toHaveText([
      "Airplane",
      "Airplane",
    ]);
    await expect(page.locator(".segment span")).toHaveText([
      "3,340 km",
      "1,496 km",
    ]);
    await expect(page.locator("footer")).toContainText("4,836 km");

    // Test the handoff in Madrid and export from the second leg to ensure
    // the downloaded video still starts in Evenes.
    const active = page.locator(".chapters .current span");
    await page.locator(".chapters .travel").first().click();
    await expect(active).toHaveText(["EVE", "MAD"]);
    await page.getByLabel("Next leg").click();
    await expect(active).toHaveText(["MAD", "MUC"]);
    await page.getByLabel("Aspect ratio").selectOption(aspect);
    await page.getByLabel("Enable music").click();
    await page.locator("header .export").click();
    await page.getByLabel("Resolution").selectOption("1080");
    await page.getByLabel("Frame rate").selectOption("30");

    const error = page.getByRole("dialog").getByRole("alert");
    const timeout = 540_000;
    const [download] = await Promise.all([
      Promise.race([
        page.waitForEvent("download", { timeout }),
        error.waitFor({ state: "visible", timeout }).then(async () => {
          throw Error("MP4 export failed. " + (await error.innerText()));
        }),
      ]),
      page.getByText("Download MP4").click(),
    ]);
    const portrait = aspect === "9:16";
    const file = `samples/Evenes-Madrid-Munich${portrait ? "-vertical" : ""}.mp4`;
    mkdirSync("samples", { recursive: true });
    await download.saveAs(file);
    const { streams } = JSON.parse(
      execFileSync(
        ffprobe.path,
        [
          "-v",
          "error",
          "-count_frames",
          "-show_entries",
          "stream=codec_name,width,height,r_frame_rate,duration,nb_frames,nb_read_frames",
          "-of",
          "json",
          file,
        ],
        { encoding: "utf8" },
      ),
    );
    const [video, audio] = streams;
    // At the default pace, both legs and the overview fit in 148 frames.
    expect(video).toMatchObject({
      codec_name: "h264",
      width: portrait ? 1080 : 1920,
      height: portrait ? 1920 : 1080,
      r_frame_rate: "30/1",
      nb_frames: "148",
      nb_read_frames: "148",
    });
    expect(Number(video.duration)).toBeCloseTo(148 / 30, 4);
    expect(audio.codec_name).toBe("aac");
    expect(
      Math.abs(Number(video.duration) - Number(audio.duration)),
    ).toBeLessThan(0.1);
  });
}
