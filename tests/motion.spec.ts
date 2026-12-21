import { test, expect } from "@playwright/test";
import { ready, replaceTrip } from "./helpers";

test("the Motion and Style panels control the timeline and the labels on the map", async ({
  page,
}) => {
  await ready(page);
  await replaceTrip(page, "MAD > MUC > BKK > MUC");
  const seek = page.getByLabel("Timeline");
  const duration = async () => Number(await seek.getAttribute("max"));
  expect(await duration()).toBeCloseTo(350 / 30, 4);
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
  await seek.fill("2.2");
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
  const city = trace.findLast((c) => c.type === "Munich")!;
  const dot = trace.findLast((c) => c.type === "arc")!;
  const distance = trace.findLast((c) => c.type === "+1,496 km")!;
  expect(city.ink).toBe("#253444");
  expect(city.y).toBeLessThan(dot.y);
  expect(distance.x).toBeCloseTo(dot.x, 2);
  expect(distance.y).toBeGreaterThan(dot.y);
  const pill = trace.findLast(
    (c) => c.type === "roundRect" && c.ink === "#fffdf6",
  )!;
  expect(pill.alpha).toBeCloseTo(0.58);
  expect(pill.x).toBeCloseTo(dot.x, 2);
  expect(
    trace.some((c) => c.type === "drawImage" && Math.abs(c.y - city.y) < 1),
  ).toBe(true);
  expect(trace.some((c) => c.type === "roundRect" && c.y >= dot.y)).toBe(false);

  await page.getByText("Motion", { exact: true }).click();
  const slider = (name: string) => page.getByRole("slider", { name });
  await expect(slider("Travel speed")).toHaveValue("4.5");
  await expect(slider("Minimum leg duration")).toHaveValue("1");
  await expect(slider("Maximum leg duration")).toHaveValue("7");
  await expect(slider("Gap between legs")).toHaveValue("0.45");
  await expect(slider("Vehicle fade-in duration")).toHaveValue("0.2");
  await slider("Travel speed").press("End");
  await expect.poll(duration).toBeCloseTo(272 / 30);
  await slider("Minimum leg duration").fill("2");
  await expect.poll(duration).toBeCloseTo(362 / 30);
  await slider("Label background opacity").fill("48");
  await page.getByLabel("Landing burst intensity").selectOption("off");
  await expect(page.locator(".saved")).toContainText("Saved");
  await page.reload();
  await expect(seek).toBeEnabled();
  await page.getByText("Motion", { exact: true }).click();
  await expect(slider("Label background opacity")).toHaveValue("48");
  await expect(page.getByLabel("Landing burst intensity")).toHaveValue("off");
  await expect.poll(duration).toBeCloseTo(362 / 30);
});
