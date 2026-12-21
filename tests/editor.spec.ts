import { test, expect } from "@playwright/test";
import { ready, replaceTrip } from "./helpers";
import { execFileSync } from "node:child_process";
import probe from "@ffprobe-installer/ffprobe";
import { mkdirSync } from "node:fs";

test("edits, reverses, undoes, saves multiple projects and reloads offline", async ({
  page,
  context,
}) => {
  const failures: string[] = [];
  page.on("pageerror", (e) => failures.push(e.message));
  await ready(page);
  await page.getByText("Add destination", { exact: true }).click();
  await page.getByPlaceholder("City, airport, IATA or lat, lon").fill("MUC");
  await page.locator(".results button").first().click();
  await expect(page.locator(".place")).toHaveCount(5);
  await page.getByLabel("Reverse route").click();
  await expect(page.locator(".place").first()).toContainText("Munich");
  await page.getByLabel("Undo").click();
  await expect(page.locator(".place").first()).toContainText("New York");
  await page.getByLabel("Redo").click();
  await page.getByLabel("Edit Munich").click();
  await page.getByLabel("Travel date").fill("2026-03-16");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await replaceTrip(page, "MAD > EVE > MAD > MUC > INN > MUC > PRG > MUC");
  await expect(page.locator(".place")).toHaveCount(8);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(".place")).toHaveCount(8);
  await expect(page.getByLabel("Play", { exact: true })).toBeEnabled();
  await page.getByLabel("Play", { exact: true }).click();
  await page.getByLabel("Pause").click();
  await page.locator(".project").click();
  await page
    .locator(".results button")
    .filter({ hasText: "Travel Wrapped" })
    .last()
    .click();
  await expect(page.locator(".place").first()).toContainText("2026-03-16");
  await page.getByText("Pick on map").click();
  await page.locator("canvas").click();
  await expect(page.locator(".place")).toHaveCount(6);
  for (const file of ["credits.txt", "terrain.txt", "third-party.txt"]) {
    const tab = await context.newPage();
    await tab.goto(new URL(file, page.url()).href);
    await expect(tab.locator("pre")).not.toBeEmpty();
    await tab.close();
  }
  expect(failures).toEqual([]);
});

test("GPX import preserves a track, every mode loads, image output is repeatable", async ({
  page,
}) => {
  await ready(page);
  await page.locator(".project").click();
  await page.getByText("New project").click();
  await page.locator("input[type=file]").setInputFiles({
    name: "Alps.gpx",
    mimeType: "application/gpx+xml",
    buffer: Buffer.from(
      '<gpx><trk><trkseg><trkpt lat="47.25" lon="11.4"/><trkpt lat="47.02" lon="11.5"/><trkpt lat="46.84" lon="11.8"/></trkseg></trk></gpx>',
    ),
  });
  await expect(page.locator(".segment")).toHaveText(/Car/);
  const slider = page.getByLabel("Timeline");
  const setTime = async (t: number) => slider.fill(String(t));
  const snap = () =>
    page.locator("canvas").evaluate((c: HTMLCanvasElement) => c.toDataURL());
  await expect(slider).toBeEnabled();
  await setTime(2);
  await page.waitForTimeout(650);
  const a = await snap();
  await setTime(1);
  await page.waitForTimeout(650);
  expect(await snap()).not.toBe(a);
  await setTime(2);
  await page.waitForTimeout(650);
  expect(await snap()).toBe(a);
  for (const name of [
    "Airplane",
    "Private jet",
    "Helicopter",
    "Car",
    "Convertible",
    "Camper van",
    "Motorcycle",
    "Bus",
    "Train",
    "Boat",
    "Ferry",
    "Bicycle",
    "Walking",
  ]) {
    await page.locator(".segment button").click();
    await page.locator(".modes").getByText(name, { exact: true }).click();
    await expect(slider).toBeEnabled();
    await expect(page.locator(".warning")).toHaveCount(0);
  }
});

test("mobile layout, mountain regions and offline portrait export", async ({
  page,
  context,
}) => {
  test.setTimeout(420000);
  mkdirSync("samples", { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await context.setOffline(true);
  for (const [name, q] of [
    ["Alps", "46.5,7.92 > 46.62,8.13"],
    ["Dolomites", "46.5,12.08 > 46.59,12.22"],
    ["Fjords", "62.06,7.2 > 62.12,7.04"],
  ]) {
    await replaceTrip(page, q);
    await page.locator(".segment button").click();
    await page.locator(".modes").getByText("Car", { exact: true }).click();
    if (name === "Alps") await page.getByText("Use direct paths").click();
    await expect(page.getByLabel("Timeline")).toBeEnabled();
    await page.getByLabel("Timeline").fill("2");
    await page.waitForTimeout(600);
    await page
      .locator("canvas")
      .screenshot({ path: "samples/" + name + ".png" });
    await expect(page.locator(".warning")).toContainText("No detailed route");
  }
  await page.getByLabel("Aspect ratio").selectOption("9:16");
  await page.getByText("Motion", { exact: true }).click();
  await page.getByRole("slider", { name: "Travel speed" }).press("End");
  await page.locator("header .export").click();
  await page.getByLabel("Resolution").selectOption("360");
  const event = page.waitForEvent("download", { timeout: 300000 });
  await page.getByText("Download MP4").click();
  await (await event).saveAs("samples/portrait.mp4");
  const info = JSON.parse(
    execFileSync(probe.path, [
      "-v",
      "error",
      "-show_streams",
      "-of",
      "json",
      "samples/portrait.mp4",
    ]).toString(),
  );
  expect(info.streams[0]).toMatchObject({
    width: 360,
    height: 640,
    codec_name: "h264",
  });
});
