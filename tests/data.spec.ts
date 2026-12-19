import { test, expect } from "@playwright/test";
import { ready, replaceTrip } from "./helpers";

test("365 stops can be loaded, saved, scrubbed and reversed", async ({
  page,
}) => {
  await ready(page);
  const codes = Array.from(
    { length: 365 },
    (_, i) => ["JFK", "LIS", "MUC", "MAD"][i % 4],
  );
  await replaceTrip(page, codes.join(" > "));
  await expect(page.locator(".place")).toHaveCount(365);
  await page.getByLabel("Timeline").press("End");
  await expect(page.locator(".chapters")).toContainText("Leg 364 of 364");
  await page.getByLabel("Reverse route").click();
  await expect(page.locator(".place").nth(1)).toContainText("MAD");
  await expect(page.locator(".saved")).toContainText("Saved");
  await page.reload();
  await expect(page.locator(".place")).toHaveCount(365);
});

test("service failures keep local lookup, terrain, imagery and direct paths available", async ({
  page,
  context,
}) => {
  const requests: string[] = [];
  await context.route("https://providers.invalid/**", (route) => {
    requests.push(route.request().url());
    return route.abort();
  });
  await ready(page);
  await replaceTrip(page, "MUC > INN");
  await page.getByLabel("Settings", { exact: true }).click();
  await page.getByLabel("Stream detailed terrain").check();
  await page
    .getByLabel(/Terrarium URL/)
    .fill("https://providers.invalid/dem/{z}/{x}/{y}.png");
  await page
    .getByLabel(/Earth image URL/)
    .fill("https://providers.invalid/image.jpg");
  await page.getByLabel(/OSRM base/).fill("https://providers.invalid");
  await page
    .getByLabel(/Geocoder URL/)
    .fill("https://providers.invalid/find?q={q}");
  await page.getByText("Save settings").click();
  await expect(page.locator(".warning")).toContainText("Imagery unavailable");
  await expect(page.locator(".warning")).toContainText("terrain unavailable");
  expect(requests.every((x) => x.endsWith(".png") || x.endsWith(".jpg"))).toBe(
    true,
  );
  await page.getByText("Add destination", { exact: true }).click();
  await page
    .getByPlaceholder("City, airport, IATA or lat, lon")
    .fill("München");
  await page.getByText(/Search online for/).click();
  await expect(page.getByRole("alert")).toContainText(
    "Online search unavailable",
  );
  await expect(page.locator(".results button").first()).toContainText("Munich");
  await page.getByLabel("Close", { exact: true }).click();
  await page.locator(".segment button").click();
  await page.locator(".modes").getByText("Car", { exact: true }).click();
  await page.locator(".segment button").click();
  expect(requests.filter((x) => x.includes("/route/"))).toHaveLength(0);
  await page.getByText("Send these two endpoints to your router").click();
  await expect(page.getByRole("alert")).toContainText(
    "Road routing unavailable",
  );
  expect(requests.filter((x) => x.includes("/route/"))).toHaveLength(1);
  await page.getByLabel("Close", { exact: true }).click();
  await expect(page.getByLabel("Play", { exact: true })).toBeEnabled();
});
