import { test, expect } from "@playwright/test";
import { ready, replaceTrip } from "./helpers";

test("road geometry is requested for one selected pair and persists locally", async ({
  page,
  context,
}) => {
  test.setTimeout(540000);
  const requests: URL[] = [];
  await context.route("https://router.invalid/**", (route) => {
    requests.push(new URL(route.request().url()));
    return route.fulfill({
      json: {
        code: "Ok",
        routes: [
          {
            geometry: {
              type: "LineString",
              coordinates: [
                [11.79, 48.35],
                [11.52, 48.14],
                [11.39, 47.26],
              ],
            },
          },
        ],
      },
    });
  });
  await ready(page);
  await replaceTrip(page, "MUC > INN");
  await page.getByLabel("Settings", { exact: true }).click();
  await page
    .getByLabel("Driving OSRM base URL")
    .fill("https://router.invalid/osrm?token={key}");
  await page.getByLabel(/API key/).fill("example");
  await page.getByText("Save settings").click();
  await page.locator(".segment button").click();
  await page.locator(".modes").getByText("Car", { exact: true }).click();
  expect(requests.length).toBe(0);
  await page.getByText("Use real roads", { exact: true }).click();
  await expect(page.getByLabel("Play", { exact: true })).toBeEnabled();
  await expect(page.locator("dialog")).toHaveCount(0);
  expect(requests).toHaveLength(1);
  expect(requests[0].pathname).toContain("/osrm/route/v1/driving/");
  expect(requests[0].searchParams.get("token")).toBe("example");
  await expect(page.locator(".saved")).toContainText("Saved");
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByLabel("Play", { exact: true })).toBeEnabled();
  await page.locator(".segment button").click();
  await expect(page.getByText("Following cached road route.")).toBeVisible();
  expect(requests).toHaveLength(1);
  await page.getByLabel("Close", { exact: true }).click();
  await context.setOffline(false);
  await expect(page.getByLabel("Play", { exact: true })).toBeEnabled();
  await page.getByText("Motion", { exact: true }).click();
  await page.getByRole("slider", { name: "Travel speed" }).press("End");
  for (let i = 0; i < 2; i++) {
    await page.locator("header .export").click();
    await page.getByLabel("Resolution").selectOption("360");
    await page.getByLabel("Frame rate").selectOption("24");
    const downloaded = page.waitForEvent("download", { timeout: 210000 });
    await page.getByText("Download MP4").click();
    expect(await (await downloaded).failure()).toBeNull();
    await page.getByLabel("Close", { exact: true }).click();
    expect(requests).toHaveLength(1);
  }
});
