import { test, expect } from "@playwright/test";
import { ready } from "./helpers";

test("the complete core search works from a cold offline reload", async ({
  page,
  context,
}) => {
  await ready(page);
  await page.evaluate(() =>
    navigator.serviceWorker.controller
      ? true
      : new Promise((r) =>
          navigator.serviceWorker.addEventListener(
            "controllerchange",
            () => r(true),
            { once: true },
          ),
        ),
  );
  const cached = await page.evaluate(async () =>
    Promise.all(
      ["places.json", "cities.tsv.gz", "airports.json.gz"].map(
        async (s) => !!(await caches.match(new URL(s, location.href))),
      ),
    ),
  );
  expect(cached).toEqual([true, true, true]);
  await context.setOffline(true);
  await page.reload();
  await page.getByText("Add destination", { exact: true }).click();
  const field = page.getByRole("combobox", { name: "Search destinations" });
  const matches = page.locator("#destinations button");
  const first = matches.first();
  for (const name of ["Hallstatt", "Hallstatt, Austria", "Hallsatt"]) {
    await field.fill(name);
    await expect(first).toContainText("Hallstatt");
    await expect(first).toContainText("Upper Austria, Austria");
  }
  for (const name of ["Alemania", "Deutschland", "Germany", "DE", "DEU"]) {
    await field.fill(name);
    await expect(first).toContainText("Goes to Berlin");
  }
  for (const [name, capital] of Object.entries({
    Austria: "Vienna",
    Monaco: "Monaco",
    "San Marino": "San Marino",
    Vatican: "Vatican City",
    Andorra: "Andorra la Vella",
    Malta: "Valletta",
    Singapore: "Singapore",
  })) {
    await field.fill(name);
    await expect(first).toContainText("Goes to " + capital);
  }
  for (const name of ["Munich", "München", "Múnich", "Muenchen"]) {
    await field.fill(name);
    await expect(first).toContainText("Munich");
    await expect(first).toContainText("City");
  }
  await field.fill("MUC");
  await expect(first).toContainText("MUC / EDDM");
  for (const [name, code] of [
    ["Salzburg", "SZG"],
    ["Innsbruck", "INN"],
  ]) {
    await field.fill(name);
    await expect(first).toContainText(name);
    await expect(first).toContainText("City");
    await expect(matches.filter({ hasText: code + " /" })).toHaveCount(1);
    await expect(matches.filter({ hasText: /helistop|heliport/i })).toHaveCount(
      0,
    );
  }
  await field.fill("Paris TX");
  await expect(first).toContainText("Texas, United States");
  await field.fill("Georgia");
  await expect(first).toContainText("Goes to Tbilisi");
  await expect(
    matches.filter({ hasText: "Georgia, United States" }).first(),
  ).toBeVisible();
  await field.fill("Santa Cruz");
  await expect(matches.nth(1)).toContainText("City");
  expect(await matches.count()).toBeLessThanOrEqual(8);
  await field.press("ArrowDown");
  await expect(matches.nth(1)).toHaveAttribute("aria-selected", "true");
  await field.press("ArrowUp");
  await expect(first).toHaveAttribute("aria-selected", "true");
  await field.fill("zzttqqwwyyxx");
  await expect(page.getByText("No matches found")).toBeVisible();
  await expect(page.locator("dialog")).toContainText("click the globe or map");
  await expect(page.getByText(/Search online for/)).toHaveCount(0);
  await field.press("Escape");
  await expect(page.locator("dialog")).toHaveCount(0);
  await page.getByText("Add destination", { exact: true }).click();
  await field.fill("Liechtenstein");
  await expect(first).toContainText("Goes to Vaduz");
  await expect(first.locator("img")).toHaveAttribute("alt", "LI");
  await field.press("Enter");
  await expect(page.locator(".city b").last()).toHaveText("Vaduz");
  await expect(page.locator(".place img").last()).toHaveAttribute("alt", "LI");
  await page.locator(".project").click();
  await page.getByText("New project").click();
  await page.getByText("Paste route", { exact: true }).click();
  const text = page.locator("textarea");
  await text.fill("Santa Cruz > zzttqqwwyyxx");
  await page.getByText("Review route").click();
  await expect(page.getByText("Add 2 stops")).toBeDisabled();
  await expect(page.getByText(/Confirm the destination/).first()).toBeVisible();
  await text.fill("MAD > Hallstatt > Liechtenstein > MUC");
  await page.getByText("Review route").click();
  await expect(page.locator("dialog select").nth(2)).toContainText("Vaduz");
  await page.getByText("Add 4 stops").click();
  await expect(page.locator(".city b")).toHaveText([
    "Madrid",
    "Hallstatt",
    "Vaduz",
    "Munich",
  ]);
  await expect(page.locator(".saved")).toContainText("Saved");
  await page.reload();
  await expect(page.locator(".city b")).toHaveText([
    "Madrid",
    "Hallstatt",
    "Vaduz",
    "Munich",
  ]);
});

test("a village file is fetched once, then available offline", async ({
  page,
  context,
}) => {
  await ready(page);
  async function search() {
    await page.getByText("Add destination", { exact: true }).click();
    await page
      .getByRole("combobox", { name: "Search destinations" })
      .fill("Gückelhirn");
    await expect(page.locator("#destinations button").first()).toContainText(
      "Gückelhirn",
    );
  }
  await search();
  expect(
    await page.evaluate(
      async () =>
        !!(await caches.match(new URL("villages/53.gz", location.href))),
    ),
  ).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await search();
});

test("mobile results and optional online search stay private until a click and use the cache offline", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let calls = 0;
  await context.route("https://photon.komoot.io/**", (route) => {
    calls++;
    return route.fulfill({
      json: {
        features: [
          {
            properties: {
              name: "Guest house",
              country: "Austria",
              countrycode: "AT",
            },
            geometry: { coordinates: [13.6, 47.5] },
          },
        ],
      },
    });
  });
  await ready(page);
  await page.getByLabel("Settings", { exact: true }).click();
  await page.getByLabel("Enable manual online search").check();
  await page.getByText("Save settings").click();
  await page.getByText("Add destination", { exact: true }).click();
  const input = page.getByRole("combobox", { name: "Search destinations" });
  const first = page.locator("#destinations button").first();
  await input.fill("Santa Cruz");
  await expect(first).toContainText("Santa Cruz");
  expect(
    await first.evaluate((e) => e.getBoundingClientRect().height),
  ).toBeGreaterThanOrEqual(44);
  expect(
    await page
      .locator("dialog")
      .evaluate((e) => e.scrollWidth <= e.clientWidth),
  ).toBe(true);
  await input.fill("Guest house");
  await expect(page.locator("dialog")).toContainText(
    "sends this text to photon.komoot.io",
  );
  expect(calls).toBe(0);
  await page.getByText(/Search online for/).click();
  await expect(first).toContainText("Guest house");
  expect(calls).toBe(1);
  await context.setOffline(true);
  await page.reload();
  await page.getByText("Add destination", { exact: true }).click();
  await input.fill("Guest house");
  await page.getByText(/Search online for/).click();
  await expect(first).toContainText("Guest house");
  expect(calls).toBe(1);
});
