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
