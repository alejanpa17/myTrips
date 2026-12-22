import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import ffprobe from "@ffprobe-installer/ffprobe";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { ready } from "./helpers";
import themes from "@/data/themes.json" with { type: "json" };
import { timeline } from "@/story/timeline";
const route = [
  { lat: 47.27, lon: 11.4, mode: "plane", cc: "AT", name: "Innsbruck" },
  { lat: 46.5, lon: 12.14, mode: "plane", cc: "IT", name: "Cortina" },
];
test("twelve browser MP4 exports decode and match frame and time expectations", async ({
  page,
}) => {
  test.setTimeout(1200000);
  mkdirSync("samples", { recursive: true });
  const results = [];
  await ready(page);
  await page.locator(".project").click();
  await page.getByText("New project").click();
  await page.locator("input[type=file]").setInputFiles({
    name: "Alps.geojson",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        type: "FeatureCollection",
        features: route.map((p) => ({
          type: "Feature",
          properties: { name: p.name },
          geometry: { type: "Point", coordinates: [p.lon, p.lat] },
        })),
      }),
    ),
  });
  await page.getByText("Motion", { exact: true }).click();
  await page.getByRole("slider", { name: "Travel speed" }).press("End");
  for (const mode of ["plane", "car"]) {
    if (mode === "car") {
      await page.getByText("Route", { exact: true }).click();
      await page.getByText("Airplane", { exact: true }).click();
      await page.getByText("Car", { exact: true }).click();
      await page.getByText("Use direct paths").click();
    }
    await page.getByText("Style", { exact: true }).click();
    for (const theme of themes) {
      const name = mode + "-" + theme.name.toLowerCase().replaceAll(" ", "-");
      await page.locator(".themes button").nth(theme.style).click();
      await page.locator("header .export").click();
      await page.getByLabel("Resolution").selectOption("360");
      await page.getByLabel("Frame rate").selectOption("24");
      const downloading = page.waitForEvent("download", { timeout: 150000 });
      await page.getByText("Download MP4").click();
      const file = "samples/" + name + ".mp4";
      await (await downloading).saveAs(file);
      const probe = JSON.parse(
        execFileSync(ffprobe.path, [
          "-v",
          "error",
          "-select_streams",
          "v:0",
          "-count_frames",
          "-show_entries",
          "stream=codec_name,width,height,r_frame_rate,duration,nb_frames,nb_read_frames",
          "-of",
          "json",
          file,
        ]).toString(),
      ).streams[0];
      const count = Math.ceil(
        timeline([route[0], { ...route[1], mode }], { pace: 16, fps: 24 })
          .duration * 24,
      );
      expect(probe).toMatchObject({
        codec_name: "h264",
        width: 640,
        height: 360,
        r_frame_rate: "24/1",
        nb_frames: String(count),
        nb_read_frames: String(count),
      });
      expect(+probe.duration).toBeCloseTo(count / 24, 4);
      execFileSync(ffmpeg.path, [
        "-loglevel",
        "error",
        "-xerror",
        "-i",
        file,
        "-f",
        "null",
        "-",
      ]);
      execFileSync(ffmpeg.path, [
        "-loglevel",
        "error",
        "-y",
        "-ss",
        "1.4",
        "-i",
        file,
        "-frames:v",
        "1",
        "samples/" + name + ".jpg",
      ]);
      results.push({ name, ...probe });
      console.log(name, probe.nb_read_frames, "frames");
      writeFileSync("samples/results.json", JSON.stringify(results, null, 2));
      await page.getByText("Done", { exact: true }).click();
    }
  }
});
