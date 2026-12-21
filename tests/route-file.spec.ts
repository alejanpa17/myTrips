import { test, expect } from "@playwright/test";
import { readFileSync, mkdirSync } from "node:fs";
import { ready, replaceTrip } from "./helpers";

test("the full chapter bar seeks to encoded frames including the last frame", async ({
  page,
}) => {
  test.setTimeout(300000);
  mkdirSync(".cache", { recursive: true });
  await ready(page);
  await expect(page.locator("header .project")).toContainText("Travel Wrapped");
  await replaceTrip(page, "MAD > MUC > BKK > MUC");
  const seek = page.getByLabel("Timeline", { exact: true });
  const bar = page.locator(".chapters");
  const count = Number(await seek.getAttribute("max")) * 30;
  expect(count).toBe(182);
  await expect(bar.locator("button")).toHaveCount(7);
  const widths = await bar.evaluate((el) =>
    Array.from(el.children).map(
      (x) => x.getBoundingClientRect().width / el.getBoundingClientRect().width,
    ),
  );
  const starts = [0, 11, 32, 35, 62, 65, 92, 182];
  for (let i = 0; i < 7; i++) {
    expect(widths[i] * count).toBeCloseTo(starts[i + 1] - starts[i], 1);
    const segment = bar.locator("button").nth(i);
    await segment.click();
    expect(Number(await seek.inputValue())).toBeCloseTo(starts[i] / 30, 7);
    await expect(segment).toHaveAttribute("aria-current", "step");
  }
  await seek.press("ArrowRight");
  expect(Number(await seek.inputValue())).toBeCloseTo(93 / 30, 7);
  await seek.press("End");
  await expect(page.locator(".timer")).toHaveText("00:06.067 / 00:06.067");
  await expect(bar.locator(".current")).toHaveText("Overview");
  await page.screenshot({ path: ".cache/overview5.jpg" });
  await page.getByText("Motion", { exact: true }).click();
  const slider = (name: string) => page.getByRole("slider", { name });
  const zoom = slider("Camera zoom");
  await expect(zoom).toHaveAttribute("min", "0.1");
  await expect(zoom).toHaveValue("0.2");
  await expect(page.getByLabel("Custom paint")).toHaveValue("#ffffff");
  await expect(page.getByLabel("Contrails")).not.toBeChecked();
  await slider("Intro length").fill("0");
  await expect(bar.locator(".intro")).toHaveCount(0);
  await slider("Gap between legs").fill("1");
  await expect
    .poll(async () => Number(await seek.getAttribute("max")))
    .toBeCloseTo(226 / 30, 6);
  await zoom.press("Home");
  await expect(zoom).toHaveValue("0.1");
  await seek.fill("3.3");
  await page.waitForTimeout(500);
  await page.screenshot({ path: ".cache/wide5.jpg" });
  await page.getByLabel("Aspect ratio").selectOption("9:16");
  await seek.fill("3.6");
  await page.waitForTimeout(500);
  await page.locator("canvas").screenshot({ path: ".cache/portrait5.jpg" });
  await page.getByLabel("Aspect ratio").selectOption("16:9");
  await page.getByText("Style", { exact: true }).click();
  await page.getByText("Minimal Light", { exact: true }).click();
  await seek.fill("1.2");
  await page.waitForTimeout(500);
  await page.screenshot({ path: ".cache/light5.jpg" });
  await page.getByRole("button", { name: "Motion", exact: true }).click();
  await page.getByLabel("Contrails").check();
  await page.getByLabel("Custom paint").fill("#fe7355");
  await page.getByText("Reset to defaults", { exact: true }).click();
  await expect(zoom).toHaveValue("0.2");
  await expect(page.getByLabel("Custom paint")).toHaveValue("#ffffff");
  await expect(page.getByLabel("Contrails")).not.toBeChecked();
  await expect(bar.locator(".intro")).toHaveCount(1);
});

test("offline mobile downloads and imports all five formats as separate full projects", async ({
  page,
  context,
}) => {
  test.setTimeout(300000);
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page);
  await replaceTrip(page, "MAD > MUC > BKK > MUC");
  await context.setOffline(true);
  await page.locator(".project").click();
  await page.getByLabel("Project name").fill("Winter / A & B");
  await page.getByText("Rename", { exact: true }).click();
  await page.getByText("Motion", { exact: true }).click();
  await page.getByLabel("Travel speed").fill("2");
  await page.getByLabel("Camera zoom").fill("0.1");
  await page.getByLabel("Minimum leg duration (s)").fill("0.1");
  await page.getByLabel("Vehicle fade-in duration (s)").fill("0.5");
  await page.getByLabel("Contrails").check();
  await page.getByLabel("Custom paint").fill("#ff550f");
  await page.getByText("Route", { exact: true }).click();
  const seek = page.getByLabel("Timeline", { exact: true });
  const duration = await seek.getAttribute("max");
  await page.screenshot({ path: ".cache/mobile5.jpg" });
  const upload = page.locator("input[type=file]");
  let original = "";
  for (const ext of ["json", "txt", "geojson", "gpx", "kml", "json"]) {
    await page.getByLabel("Export route", { exact: true }).click();
    await page.getByLabel("Route format").selectOption(ext);
    const done = page.waitForEvent("download");
    await page.getByText("Download route").click();
    const file = await done;
    expect(file.suggestedFilename()).toBe("Winter-A-B." + ext);
    const buffer = readFileSync(await file.path());
    if (ext === "json") {
      if (original) {
        expect(JSON.parse(buffer.toString())).toEqual(JSON.parse(original));
        break;
      }
      original = buffer.toString();
    }
    if (ext === "txt")
      expect(buffer.toString().split("\n")[0]).toBe("MAD > MUC > BKK > MUC");
    await page.locator(".project").click();
    await page.getByText("New project", { exact: true }).click();
    await expect(page.locator(".project")).toContainText("Travel Wrapped");
    await upload.setInputFiles({
      name: file.suggestedFilename(),
      mimeType: "application/octet-stream",
      buffer,
    });
    await expect(page.locator(".project")).toContainText("Winter / A & B");
    await expect(seek).toBeEnabled();
    await expect(seek).toHaveAttribute("max", duration!);
    await expect(page.locator(".place")).toHaveCount(4);
  }
  await upload.setInputFiles({
    name: "future.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({ ...JSON.parse(original), version: 999 }),
    ),
  });
  await expect(page.getByRole("alert")).toContainText(
    "Unsupported Travel Wrapped file version",
  );
  await page.getByLabel("Close", { exact: true }).click();
  await page.reload();
  await expect(seek).toBeEnabled();
  await expect(page.locator(".project")).toContainText("Winter / A & B");
  await page.getByText("Motion", { exact: true }).click();
  await expect(page.getByLabel("Camera zoom")).toHaveValue("0.1");
  await expect(page.getByLabel("Minimum leg duration (s)")).toHaveValue("0.1");
  await expect(page.getByLabel("Vehicle fade-in duration (s)")).toHaveValue(
    "0.5",
  );
  await expect(page.getByLabel("Contrails")).toBeChecked();
  await expect(page.getByLabel("Custom paint")).toHaveValue("#ff550f");
});
