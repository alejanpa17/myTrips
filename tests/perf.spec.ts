import { test, expect } from "@playwright/test";
import { ready } from "./helpers";

test("playback switches grids and pause restores the same full-detail pixels", async ({
  page,
}) => {
  await page.goto("./?perf=1");
  await expect(page.getByLabel("Play", { exact: true })).toBeEnabled();
  for (const [short, columns] of [
    [540, 128],
    [720, 160],
    [900, 200],
    [1080, 244],
  ]) {
    await page.getByLabel("Settings", { exact: true }).click();
    await page.getByLabel("Preview resolution").selectOption(String(short));
    await page.getByText("Save settings").click();
    await expect(page.locator("canvas")).toHaveAttribute(
      "height",
      String(short),
    );
    const result = await page.evaluate(async () => {
      const { history } = (
        window as unknown as { __twPerf: { history: Record<string, number>[] } }
      ).__twPerf;
      const frame = () => history.at(-1)!;
      const canvas = document.querySelector("canvas")!;
      const raf = window.requestAnimationFrame.bind(window);
      const settle = () =>
        new Promise<void>((done) => raf(() => raf(() => done())));
      await settle();
      const before = canvas.toDataURL(),
        full = frame().triangles;
      // Hold the playhead fixed so a change in time cannot trigger the redraw.
      window.requestAnimationFrame = () => 0;
      try {
        document
          .querySelector<HTMLButtonElement>('[aria-label="Play"]')!
          .click();
        await settle();
        const moving = frame().triangles;
        document
          .querySelector<HTMLButtonElement>('[aria-label="Pause"]')!
          .click();
        await settle();
        return {
          removed: full - moving,
          restored: frame().triangles === full && canvas.toDataURL() === before,
        };
      } finally {
        window.requestAnimationFrame = raf;
      }
    });
    expect(result).toEqual({
      removed: 166400 - columns * columns,
      restored: true,
    });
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
