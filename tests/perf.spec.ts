import { test, expect } from "@playwright/test";
import { ready, replaceTrip } from "./helpers";

for (const theme of ["Cinematic Atlas", "Dark Cinematic"]) {
  test(`cached GPU overlays match the canvas reference across seeks and fades in ${theme}`, async ({
    page,
  }) => {
    await page.goto("./?perf=1");
    await expect(page.getByLabel("Play", { exact: true })).toBeEnabled();
    await replaceTrip(page, "MAD > MUC > BKK > MUC");
    await page.getByText("Style", { exact: true }).click();
    await page.getByRole("button", { name: theme, exact: true }).click();
    await page.getByLabel("City labels").check();
    await page.getByLabel("Country labels").check();
    const seek = page.getByLabel("Timeline", { exact: true });
    const times =
      theme === "Dark Cinematic"
        ? [0.2, 1.4, 2.4, 5.3]
        : [0.2, 0.6, 1.1, 1.4, 2.4, 3.1, 4.4, 4.8, 5.1, 5.3, 6, 0.4, 2.1];
    const full = await page.locator("canvas").evaluate((el) => {
      const canvas = el as HTMLCanvasElement;
      return canvas.width * canvas.height;
    });
    const read = () =>
      page.evaluate(() => {
        const api = (
          window as unknown as {
            __twPerf: { history: Record<string, number>[] };
          }
        ).__twPerf;
        return api.history.at(-1)!;
      });
    await page.evaluate(() => {
      const frames = new Map<number, Uint8Array>();
      let reads = 0;
      const proto = CanvasRenderingContext2D.prototype;
      const original = proto.getImageData;
      proto.getImageData = function (...args) {
        reads++;
        return original.apply(this, args);
      };
      Object.assign(window, {
        compareFrame(t: number) {
          const canvas = document.querySelector("canvas")!;
          const gl = canvas.getContext("webgl2")!;
          const { width, height } = canvas;
          const data = new Uint8Array(width * height * 4);
          gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
          const prev = frames.get(t);
          if (!prev) frames.set(t, data);
          let diff = 0,
            large = 0;
          if (prev)
            for (let i = 0; i < data.length; i += 4) {
              let peak = 0;
              for (let c = i; c < i + 3; c++) {
                const d = Math.abs(data[c] - prev[c]);
                diff += d;
                peak = Math.max(peak, d);
              }
              if (peak > 64) large++;
            }
          return {
            reads,
            mean: diff / (width * height * 3),
            large: large / (width * height),
          };
        },
      });
    });
    for (const pass of ["cold", "warm", "reference"]) {
      await page.evaluate((enabled) => {
        (
          window as unknown as { __twPerf: { fullOverlay: boolean } }
        ).__twPerf.fullOverlay = enabled;
      }, pass === "reference");
      for (const t of times) {
        await seek.fill(String(t));
        await expect.poll(async () => (await read()).time).toBe(t);
        const { overlayPixels, overlayUploads, overlayHits } = await read();
        const frame = await page.evaluate(
          (time) =>
            (
              window as unknown as {
                compareFrame(t: number): {
                  reads: number;
                  mean: number;
                  large: number;
                };
              }
            ).compareFrame(time),
          t,
        );
        expect(frame.reads).toBe(0);
        if (pass === "reference") {
          expect(overlayPixels).toBe(full);
          // Filtering, antialiasing and group opacity change some edge pixels.
          expect(frame.mean, `mean RGB difference at ${t}s`).toBeLessThan(1.5);
          expect(frame.large, `large differences at ${t}s`).toBeLessThan(0.005);
        } else if (pass === "warm") {
          expect(frame.mean, `repeat seek at ${t}s`).toBe(0);
          expect(overlayHits).toBeGreaterThan(0);
          expect(overlayPixels).toBe(0);
          expect(overlayUploads).toBe(0);
        }
      }
    }
  });
}

test("playback, pause and seeking share one terrain grid at every preview resolution", async ({
  page,
}) => {
  await page.goto("./?perf=1");
  const play = page.getByLabel("Play", { exact: true });
  const timeline = page.getByLabel("Timeline", { exact: true });
  await expect(play).toBeEnabled();
  for (const short of [540, 720, 900, 1080]) {
    await page.getByLabel("Settings", { exact: true }).click();
    await page.getByLabel("Preview resolution").selectOption(String(short));
    await page.getByText("Save settings").click();
    await expect(page.locator("canvas")).toHaveAttribute(
      "height",
      String(short),
    );
    await timeline.press("Home");
    const snapshot = () =>
      page.evaluate(() => {
        const { history } = (
          window as unknown as {
            __twPerf: { history: Record<string, number>[] };
          }
        ).__twPerf;
        return history.at(-1)!;
      });
    await expect
      .poll(snapshot)
      .toMatchObject({ time: 0, terrainVertices: 8320 });
    await play.click();
    await expect
      .poll(async () => {
        const frame = await snapshot();
        return frame.time > 0 && frame.ticks > 0 ? frame.terrainVertices : 0;
      })
      .toBe(8320);
    await page.getByLabel("Pause", { exact: true }).click();
    const frame = await snapshot();
    expect(frame.terrainVertices).toBe(8320);
    const pixels = () =>
      page
        .locator("canvas")
        .evaluate((el: HTMLCanvasElement) => el.toDataURL());
    const paused = await pixels();
    await timeline.press("Home");
    await expect.poll(async () => (await snapshot()).time).toBe(0);
    await timeline.fill(String(frame.time));
    await expect
      .poll(snapshot)
      .toMatchObject({ time: frame.time, terrainVertices: 8320 });
    expect(await pixels()).toBe(paused);
  }
});

test("performance instrumentation is opt-in and can time the fallback without a GPU query", async ({
  page,
}) => {
  await ready(page);
  const probe = () => page.evaluate(() => Object.hasOwn(window, "__twPerf"));
  expect(await probe()).toBe(false);
  await expect(page.locator("pre").filter({ hasText: "p95" })).toHaveCount(0);

  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype;
    const original = gl.getExtension;
    gl.getExtension = new Proxy(original, {
      apply(fn, context, args) {
        return args[0] === "EXT_disjoint_timer_query_webgl2"
          ? null
          : Reflect.apply(fn, context, args);
      },
    });
  });
  await page.goto("./?perf=1&finish=1");
  await expect(page.getByLabel("Play", { exact: true })).toBeEnabled();
  expect(await probe()).toBe(true);
  await page.getByLabel("Play", { exact: true }).click();
  const hud = page.locator("pre").filter({ hasText: "finish estimate" });
  await expect(hud).toContainText("p95");
  await expect(hud).toContainText("triangles");
  await expect
    .poll(() =>
      page.evaluate(() => {
        const { history } = (
          window as unknown as {
            __twPerf: { history: Record<string, number>[] };
          }
        ).__twPerf;
        return history.some(
          (f) =>
            f.ticks > 0 &&
            f.dt > 0 &&
            f.gpu >= 0 &&
            f.draw >= f.submit &&
            f.calls >= 2 &&
            f.triangles > 0 &&
            f.textures > 0 &&
            [
              "film.frame",
              "framing",
              "map.update",
              "surface/relief sampling",
              "night lights",
              "story()",
              "label layout",
              "vehicle animate/traverse",
              "lines",
              "overlay upload",
              "terrain pass",
              "scene pass",
            ].every((k) => Number.isFinite(f[k])),
        );
      }),
    )
    .toBe(true);
});
