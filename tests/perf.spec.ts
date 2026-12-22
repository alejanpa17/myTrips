import { test, expect } from "@playwright/test";
import { ready } from "./helpers";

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
