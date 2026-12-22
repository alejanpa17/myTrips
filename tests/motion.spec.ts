import { test, expect } from "@playwright/test";
import { ready, replaceTrip } from "./helpers";
import { execFileSync } from "node:child_process";
import ffprobe from "@ffprobe-installer/ffprobe";

test("the closing card has a custom title and a zero outro removes it from the MP4", async ({
  page,
}) => {
  await ready(page);
  await replaceTrip(page, "EVE > MAD > MUC");
  await page.getByText("Motion", { exact: true }).click();
  const title = page.getByLabel("Overview Title");
  const outro = page.getByLabel("Outro length (s)");
  const seek = page.getByLabel("Timeline", { exact: true });
  await expect(title).toHaveValue("Travel Wrapped");
  await expect(outro).toHaveValue("3");
  await page.evaluate(() => {
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      if (args[0] === "My winter trip")
        document.body.dataset.paintedTitle = args[0];
      return original.apply(this, args);
    };
  });
  await title.fill("My winter trip");
  await seek.press("End");
  await expect(page.locator("body")).toHaveAttribute(
    "data-painted-title",
    "My winter trip",
  );
  await outro.press("Home");
  await expect(outro).toHaveValue("0");
  await expect(page.locator(".chapters .overview")).toHaveCount(0);
  await expect(page.locator(".saved")).toContainText("Saved");
  await page.reload();
  await expect(seek).toBeEnabled();
  await page.getByText("Motion", { exact: true }).click();
  await expect(title).toHaveValue("My winter trip");
  await expect(outro).toHaveValue("0");
  await seek.press("End");
  await expect(page.locator(".currentPhase")).toHaveText("Leg 2");
  const expectedFrames = Math.round(
    Number(await seek.getAttribute("max")) * 30,
  );
  await page.locator("header .export").click();
  await page.getByLabel("Resolution").selectOption("360");
  const downloading = page.waitForEvent("download");
  await page.getByText("Download MP4").click();
  const path = await (await downloading).path();
  const frames = execFileSync(ffprobe.path, [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-count_frames",
    "-show_entries",
    "stream=nb_read_frames",
    "-of",
    "csv=p=0",
    path,
  ]);
  expect(Number(frames.toString().trim())).toBe(expectedFrames);
  await page.getByText("Done", { exact: true }).click();
  await page.getByText("Reset to defaults", { exact: true }).click();
  await expect(outro).toHaveValue("3");
  await expect(title).toHaveValue("Travel Wrapped");
});

test("the Motion and Style panels control the timeline and the labels on the map", async ({
  page,
}) => {
  // Capture layout coordinates from the full canvas, then sample the GPU marker.
  await page.goto("./?perf=1&fullOverlay=1");
  await expect(page.getByLabel("Play", { exact: true })).toBeEnabled();
  await replaceTrip(page, "MAD > MUC > BKK > MUC");
  const seek = page.getByLabel("Timeline");
  const duration = async () => Number(await seek.getAttribute("max"));
  expect(await duration()).toBeCloseTo(182 / 30, 4);
  await page.getByText("Style", { exact: true }).click();
  await page.getByText("Minimal Light", { exact: true }).click();
  await expect(page.getByLabel("Tint", { exact: true })).toHaveValue("#fffdf6");
  // Record actual canvas calls, including the transforms of the map anchors.
  await page.evaluate(() => {
    const trace: {
      type: string;
      x: number;
      y: number;
      ink: string;
      alpha: number;
    }[] = [];
    Object.assign(window, { trace });
    const proto = CanvasRenderingContext2D.prototype;
    for (const key of ["fillText", "arc", "roundRect", "drawImage"] as const) {
      const original = proto[key];
      Object.defineProperty(proto, key, {
        configurable: true,
        value: function (this: CanvasRenderingContext2D, ...args: unknown[]) {
          const m = this.getTransform();
          const text = key === "fillText";
          const point = new DOMPoint(
            text ? Number(args[1]) : 0,
            text ? Number(args[2]) : 0,
          ).matrixTransform(m);
          trace.push({
            type: text ? String(args[0]) : key,
            x: point.x,
            y: point.y,
            ink: String(this.fillStyle),
            alpha: this.globalAlpha,
          });
          return Reflect.apply(original, this, args);
        },
      });
    }
  });
  await seek.fill("1.4");
  const trace = await page.evaluate(async () => {
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    return (
      window as unknown as {
        trace: {
          type: string;
          x: number;
          y: number;
          ink: string;
          alpha: number;
        }[];
      }
    ).trace;
  });
  // The wider view includes Madrid's dot too. The active landing marker
  // is painted first after the distance, before previously visited stops.
  const arrival = trace.slice(
    trace.findLastIndex((c) => c.type === "+1,496 km"),
  );
  const distance = arrival[0];
  const dot = arrival.find((c) => c.type === "arc")!;
  const city = arrival.find((c) => c.type === "Munich")!;
  expect(city.ink).toBe("#253444");
  expect(city.y).toBeLessThan(dot.y);
  expect(distance.x).toBeCloseTo(dot.x, 2);
  expect(distance.y).toBeGreaterThan(dot.y);
  const pill = arrival.find(
    (c) => c.type === "roundRect" && c.ink === "#fffdf6",
  )!;
  expect(pill.alpha).toBeCloseTo(0.55);
  expect(pill.x).toBeCloseTo(dot.x, 2);
  expect(
    arrival.some((c) => c.type === "drawImage" && Math.abs(c.y - city.y) < 1),
  ).toBe(true);
  expect(
    arrival.filter(
      (c) =>
        c.type === "roundRect" && Math.abs(c.x - dot.x) < 1 && c.y >= dot.y,
    ),
  ).toEqual([]);
  await page.evaluate(() => {
    (
      window as unknown as { __twPerf: { fullOverlay: boolean } }
    ).__twPerf.fullOverlay = false;
  });
  await seek.fill("1.2");
  await seek.fill("1.4");
  await expect
    .poll(() =>
      page.evaluate(({ x, y }) => {
        const canvas = document.querySelector("canvas")!;
        const gl = canvas.getContext("webgl2")!;
        const pixel = new Uint8Array(4);
        gl.readPixels(
          Math.floor(x),
          canvas.height - 1 - Math.floor(y),
          1,
          1,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          pixel,
        );
        return Array.from(pixel);
      }, dot),
    )
    .toEqual([0xe6, 0x52, 0x24, 255]);

  await page.getByText("Motion", { exact: true }).click();
  const slider = (name: string) => page.getByRole("slider", { name });
  const checkDefaults = async () => {
    for (const [label, value] of Object.entries({
      "Travel speed": 10,
      "Minimum leg duration": 0.1,
      "Maximum leg duration": 5,
      "Gap between legs": 0.1,
      "Intro length": 0.35,
      "Outro length": 3,
      "Vehicle fade-in duration": 0.1,
      "Label background opacity": 55,
      "Camera zoom": 0.2,
      "Camera tilt": 1,
      "Opening & closing rotation": 0,
      "Reveal destination": 25,
      "Fade in (s)": 0.2,
      "Hold (s)": 2.5,
      "Fade out (s)": 0.4,
      "Vehicle size": 0.7,
      "Flight altitude": 1,
    }))
      await expect(slider(label)).toHaveValue(String(value));
    await expect(page.getByLabel("Landing burst intensity")).toHaveValue(
      "strong",
    );
    await expect(page.getByLabel("Custom paint")).toHaveValue("#ffffff");
    await expect(page.getByLabel("Contrails")).not.toBeChecked();
  };
  await checkDefaults();
  await slider("Travel speed").press("End");
  await expect.poll(duration).toBeCloseTo(154 / 30);
  await slider("Minimum leg duration").fill("1");
  await expect.poll(duration).toBeCloseTo(197 / 30);
  await slider("Minimum leg duration").press("Home");
  await expect(slider("Minimum leg duration")).toHaveValue("0.1");
  await expect.poll(duration).toBeCloseTo(154 / 30);
  await slider("Minimum leg duration").fill("2");
  await expect.poll(duration).toBeCloseTo(287 / 30);
  await slider("Label background opacity").fill("48");
  await page.getByLabel("Landing burst intensity").selectOption("off");
  await expect(page.locator(".saved")).toContainText("Saved");
  await page.reload();
  await expect(seek).toBeEnabled();
  await page.getByText("Motion", { exact: true }).click();
  await expect(slider("Label background opacity")).toHaveValue("48");
  await expect(page.getByLabel("Landing burst intensity")).toHaveValue("off");
  await expect.poll(duration).toBeCloseTo(287 / 30);
  await page.getByText("Reset to defaults", { exact: true }).click();
  await checkDefaults();
  await expect.poll(duration).toBeCloseTo(182 / 30);
});
