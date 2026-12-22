import { test, expect } from "@playwright/test";
import { existsSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { gunzipSync } from "node:zlib";
import ffprobe from "@ffprobe-installer/ffprobe";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { ready, replaceTrip, compareExportFrames } from "./helpers";

test("Innsbruck to Prague on a cached full OSRM route", async ({
  page,
  context,
}) => {
  test.setTimeout(900000);
  mkdirSync(".cache", { recursive: true });
  mkdirSync("samples", { recursive: true });
  const source = ".cache/inn.json";
  // The committed track and distance come from the same OSRM response.
  const recorded = {
    distance: 548941.3,
    geometry: {
      type: "LineString",
      coordinates: JSON.parse(
        gunzipSync(readFileSync("scripts/inn-prague.json.gz")).toString(),
      ),
    },
  };
  const live = process.env.ROAD_SAMPLE === "1";
  let requests = 0;
  await context.route("https://routing.openstreetmap.de/**", async (route) => {
    requests++;
    const url = new URL(route.request().url());
    expect(url.pathname).toBe(
      "/routed-car/route/v1/driving/11.39454,47.26266;14.42076,50.08804",
    );
    expect(url.searchParams.get("overview")).toBe("full");
    if (!live)
      return route.fulfill({ json: { code: "Ok", routes: [recorded] } });
    if (!existsSync(source)) {
      const response = await route.fetch();
      if (!response.ok()) return route.fulfill({ response });
      writeFileSync(source, await response.body());
    }
    await route.fulfill({ contentType: "application/json", path: source });
  });
  await ready(page);
  await replaceTrip(page, "Innsbruck > Prague");
  await page.locator(".segment button").click();
  await page.locator(".modes").getByText("Car", { exact: true }).click();
  await expect(page.getByText("Use real roads", { exact: true })).toBeVisible();
  expect(requests).toBe(0);
  await page.getByText("Use real roads", { exact: true }).click();
  const play = page.getByLabel("Play", { exact: true });
  await expect(play).toBeEnabled();
  const route = live
    ? JSON.parse(readFileSync(source, "utf8")).routes[0]
    : recorded;
  expect(route.geometry.coordinates.length).toBeGreaterThan(2000);
  const label = await page.locator(".segment span").innerText();
  expect(Math.abs(parseInt(label) - route.distance / 1000)).toBeLessThan(3);
  console.log(label, route.geometry.coordinates.length, "vertices");
  expect(requests).toBe(1);
  await expect(page.locator(".saved")).toContainText("Saved");
  await context.setOffline(true);
  await page.reload();
  await expect(play).toBeEnabled();
  await expect(page.locator(".segment span")).toHaveText(label);
  await expect(page.locator(".routeWarning")).toHaveCount(0);
  const duration = Number(
    await page.getByLabel("Timeline").getAttribute("max"),
  );
  const times = [0.2, 0.4, 0.6, 1, 1.5, 1.7, 1.8, 2.3, 3.3, 4.5];
  await compareExportFrames(page, times);
  const file = "samples/Innsbruck-Prague.mp4";
  await page.locator("header .export").click();
  await page.getByLabel("Resolution").selectOption("720");
  await page.getByLabel("Frame rate").selectOption("30");
  const save = page.waitForEvent("download", { timeout: 810000 });
  await page.getByText("Download MP4").click();
  await (await save).saveAs(file);
  const stream = JSON.parse(
    execFileSync(
      ffprobe.path,
      [
        "-v",
        "error",
        "-count_frames",
        "-show_entries",
        "stream=codec_name,width,height,r_frame_rate,duration,nb_read_frames",
        "-of",
        "json",
        file,
      ],
      { encoding: "utf8" },
    ),
  ).streams[0];
  console.log(stream);
  expect(stream).toMatchObject({
    codec_name: "h264",
    width: 1280,
    height: 720,
    r_frame_rate: "30/1",
    nb_read_frames: String(Math.ceil(duration * 30)),
  });
  expect(+stream.duration).toBeCloseTo(Math.ceil(duration * 30) / 30, 4);
  const select = times.map((t) => "eq(n," + Math.round(t * 30) + ")").join("+");
  execFileSync(ffmpeg.path, [
    "-v",
    "error",
    "-xerror",
    "-y",
    "-i",
    file,
    "-vf",
    "select='" + select + "',scale=384:216,tile=2x5",
    "-frames:v",
    "1",
    "-q:v",
    "2",
    "samples/Innsbruck-Prague.jpg",
  ]);
  expect(requests).toBe(1);
  const results = await page.evaluate(() => {
    const { compared, different } = window as unknown as {
      compared: number[];
      different: number[];
    };
    return { compared, different };
  });
  console.log(results);
  expect(results.compared).toEqual(times);
  expect(results.different).toEqual([]);
});
