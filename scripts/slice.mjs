// End-to-end New York to Lisbon showcase generated through the production UI.
import { chromium } from "playwright";
import { preview } from "vite";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import ffprobe from "@ffprobe-installer/ffprobe";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
const portrait = process.argv.includes("--portrait");
const uhd = process.argv.includes("--uhd");
const width = uhd ? 3840 : 1920,
  height = uhd ? 2160 : 1080,
  fps = uhd ? 60 : 30;
const base =
  "samples/Atlantic" + (portrait ? "-vertical" : "") + (uhd ? "-4k60" : "");
mkdirSync("samples", { recursive: true });
const server = await preview({ preview: { host: "127.0.0.1", port: 4188 } });
const b = await chromium.launch({
  channel: "chromium",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  p.on("pageerror", console.error);
  p.setDefaultTimeout(75000);
  await p.goto(server.resolvedUrls.local[0]);
  await p.waitForSelector("header .export:enabled");
  await p.screenshot({ path: "samples/editor.png" });
  await p.getByLabel("Edit Rome").click();
  await p.getByLabel("Delete stop").click();
  await p.getByLabel("Edit Paris").click();
  await p.getByLabel("Delete stop").click();
  if (portrait) await p.getByLabel("Aspect ratio").selectOption("9:16");
  if (uhd) {
    await p.getByText("Motion", { exact: true }).click();
    await p.getByRole("slider", { name: "Travel speed" }).press("End");
  }
  await p.getByLabel("Enable music").click();
  await p.waitForSelector("header .export:enabled");
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await p.context().setOffline(true);
  await p.locator("header .export").click();
  await p.getByLabel("Resolution").selectOption(String(height));
  await p.getByLabel("Frame rate").selectOption(String(fps));
  const file = Promise.race([
    p.waitForEvent("download", { timeout: 900000 }),
    p
      .locator("dialog [role=alert]")
      .waitFor({ timeout: 900000 })
      .then(async () => {
        throw Error(await p.locator("dialog [role=alert]").innerText());
      }),
  ]);
  await p.getByText("Download MP4").click();
  const mp4 = base + ".mp4";
  await (await file).saveAs(mp4);
  const info = JSON.parse(
    execFileSync(ffprobe.path, [
      "-v",
      "error",
      "-show_entries",
      "stream=codec_name,width,height,r_frame_rate,duration,nb_frames,nb_read_frames",
      "-count_frames",
      "-of",
      "json",
      mp4,
    ]).toString(),
  );
  console.log(info);
  const video = info.streams.find((s) => s.codec_name === "h264");
  assert.equal(video.width, portrait ? height : width);
  assert.equal(video.height, portrait ? width : height);
  assert.equal(video.r_frame_rate, fps + "/1");
  assert.equal(video.nb_frames, video.nb_read_frames);
  assert(Math.abs(video.duration - video.nb_frames / fps) < 0.001);
  assert(
    info.streams.some(
      (s) =>
        s.codec_name === "aac" && Math.abs(video.duration - s.duration) < 0.1,
    ),
  );
  execFileSync(ffmpeg.path, [
    "-v",
    "error",
    "-xerror",
    "-i",
    mp4,
    "-f",
    "null",
    "-",
  ]);
  writeFileSync(base + ".json", JSON.stringify(info, null, 2));
} finally {
  await b.close();
  server.httpServer.close();
}
