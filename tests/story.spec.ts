import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import ffprobe from "@ffprobe-installer/ffprobe";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { ready, replaceTrip } from "./helpers";

test("Madrid to Munich to Bangkok and back, offline 1080p story and preview parity", async ({
  page,
  context,
}) => {
  test.setTimeout(900_000);
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await ready(page);
  await context.setOffline(true);
  await replaceTrip(page, "MAD > MUC > BKK > MUC");
  await expect(page.locator(".segment span")).toHaveText([
    "1,496 km",
    "8,800 km",
    "8,800 km",
  ]);
  await expect(page.locator("footer")).toContainText("19,096 km");
  const settings = page.getByLabel("Settings", { exact: true });
  await settings.click();
  await page.getByLabel("Use miles").check();
  await page.getByLabel("Preview resolution").selectOption("1080");
  await page.getByText("Save settings").click();
  await expect(page.locator(".segment span")).toHaveText([
    "930 mi",
    "5,468 mi",
    "5,468 mi",
  ]);
  await expect(page.locator("footer")).toContainText("11,866 mi");
  await settings.click();
  await page.getByLabel("Use miles").uncheck();
  await page.getByText("Save settings").click();
  await page.getByLabel("Aspect ratio").selectOption("9:16");
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("height", "1920");
  // Compare the canvas captured by CanvasSource, skipping internal VideoFrame copies.
  await page.evaluate(() => {
    const expected = new Map<number, string>();
    const compared: number[] = [],
      different: number[] = [];
    Object.assign(window, { expected, compared, different });
    window.VideoFrame = new Proxy(window.VideoFrame, {
      construct(target, args) {
        const [image, init] = args;
        const t = init?.timestamp / 1e6;
        if (image instanceof HTMLCanvasElement && expected.has(t)) {
          compared.push(t);
          if (expected.get(t) !== image.toDataURL()) different.push(t);
        }
        return Reflect.construct(target, args);
      },
    });
  });
  const samples = [
    0.2, 0.4, 0.5, 0.8, 1, 1.1, 1.2, 1.4, 1.9, 2.1, 2.2, 2.4, 2.9, 3.1, 3.3,
    3.8, 4.3, 4.8, 5.3, 6,
  ];
  const seek = page.getByLabel("Timeline");
  const displayed = Number(await seek.getAttribute("max"));
  await expect(page.locator(".timer")).toContainText("00:06.067");
  for (const t of samples) {
    await seek.fill(String(t));
    await canvas.evaluate(async (el, t) => {
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
      const image = el as HTMLCanvasElement;
      (window as unknown as { expected: Map<number, string> }).expected.set(
        t,
        image.toDataURL(),
      );
    }, t);
  }
  await page.locator("header .export").click();
  await page.getByLabel("Resolution").selectOption("1080");
  await page.getByLabel("Frame rate").selectOption("30");
  const save = page.waitForEvent("download", { timeout: 810000 });
  await page.getByText("Download MP4").click();
  const file = "samples/Madrid-Munich-Bangkok-Munich.mp4";
  mkdirSync("samples", { recursive: true });
  await (await save).saveAs(file);
  const video = JSON.parse(
    execFileSync(
      ffprobe.path,
      [
        "-v",
        "error",
        "-count_frames",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=codec_name,width,height,r_frame_rate,duration,nb_frames,nb_read_frames",
        "-of",
        "json",
        file,
      ],
      { encoding: "utf8" },
    ),
  ).streams[0];
  console.log(video);
  expect(video).toMatchObject({
    codec_name: "h264",
    width: 1080,
    height: 1920,
    r_frame_rate: "30/1",
    nb_frames: "182",
    nb_read_frames: "182",
  });
  expect(+video.duration).toBeCloseTo(182 / 30, 4);
  expect(+video.duration).toBeCloseTo(displayed, 6);
  const select = samples.map((t) => `eq(n,${Math.round(t * 30)})`).join("+");
  execFileSync(ffmpeg.path, [
    "-v",
    "error",
    "-y",
    "-i",
    file,
    "-vf",
    `select='${select}',scale=234:416,tile=5x4`,
    "-frames:v",
    "1",
    "-q:v",
    "2",
    file.replace(/\.mp4$/, ".jpg"),
  ]);
  execFileSync(ffmpeg.path, [
    "-v",
    "error",
    "-xerror",
    "-i",
    file,
    "-f",
    "null",
    "-",
  ]);
  const results = await page.evaluate(() => {
    const { compared, different } = window as unknown as {
      compared: number[];
      different: number[];
    };
    return { compared, different };
  });
  console.log(results);
  expect(results.compared).toEqual(samples);
  expect(results.different).toEqual([]);
  expect(errors).toEqual([]);
});
