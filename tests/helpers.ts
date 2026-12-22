import { expect, type Page } from "@playwright/test";
export async function ready(p: Page) {
  await p.goto("./");
  await expect(p.getByLabel("Play", { exact: true })).toBeEnabled();
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
}
export async function replaceTrip(p: Page, q: string) {
  await p.locator(".project").click();
  await p.getByText("New project").click();
  await p.getByText("Paste route", { exact: true }).click();
  await p.locator("textarea").fill(q);
  await p.getByText("Review route").click();
  await p.getByText(/Add \d+ stops/).click();
  await expect(p.getByLabel("Play", { exact: true })).toBeEnabled();
}

// OffscreenCanvas has no synchronous toDataURL. Compare WebGL pixels before
// the encoder sees them, ignoring the internal copies of each VideoFrame.
export async function compareExportFrames(page: Page, times: number[]) {
  await page.evaluate(() => {
    const preview = document.querySelector("canvas")!;
    const expected = new Map<number, Uint8Array>();
    const compared: number[] = [],
      different: number[] = [];
    function pixels(canvas: HTMLCanvasElement | OffscreenCanvas) {
      const { width, height } = canvas;
      const gl = canvas.getContext("webgl2") as WebGL2RenderingContext;
      const data = new Uint8Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
      return data;
    }
    Object.assign(window, {
      capturePreview(t: number) {
        expected.set(t, pixels(preview));
      },
      compared,
      different,
    });
    window.VideoFrame = new Proxy(window.VideoFrame, {
      construct(target, args) {
        const [source, init] = args;
        const t = init?.timestamp / 1e6;
        const reference = expected.get(t);
        if (reference && source instanceof OffscreenCanvas) {
          const actual = pixels(source);
          compared.push(t);
          if (
            actual.length !== reference.length ||
            actual.some((v, i) => v !== reference[i])
          )
            different.push(t);
          expected.delete(t);
        }
        return Reflect.construct(target, args);
      },
    });
  });
  for (const t of times) {
    await page.getByLabel("Timeline", { exact: true }).fill(String(t));
    await page.evaluate(async (time) => {
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
      (window as unknown as { capturePreview(t: number): void }).capturePreview(
        time,
      );
    }, t);
  }
}
