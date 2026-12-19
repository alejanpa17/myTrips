import { test, expect } from "@playwright/test";
import { ready, replaceTrip } from "./helpers";

test("road geometry is requested for one selected pair and persists locally", async ({
  page,
  context,
}) => {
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
    .getByLabel("OSRM base URL")
    .fill("https://router.invalid/osrm?token={key}");
  await page.getByLabel(/API key/).fill("example");
  await page.getByText("Save settings").click();
  await page.locator(".segment button").click();
  await page.locator(".modes").getByText("Car", { exact: true }).click();
  await page.locator(".segment button").click();
  expect(requests.length).toBe(0);
  await page.getByText("Send these two endpoints to your router").click();
  await expect(page.locator("dialog")).toHaveCount(0);
  expect(requests).toHaveLength(1);
  expect(requests[0].pathname).toContain("/osrm/route/v1/driving/");
  expect(requests[0].searchParams.get("token")).toBe("example");
  await expect(page.locator(".saved")).toContainText("Saved");
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByLabel("Play", { exact: true })).toBeEnabled();
  await page.locator(".segment button").click();
  await expect(page.getByText("Following saved track.")).toBeVisible();
  expect(requests).toHaveLength(1);
});
