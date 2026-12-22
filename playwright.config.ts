import { defineConfig } from "@playwright/test";

// Use the runner's Chrome for specs that require H.264 WebCodecs support.
const videoSpecs =
  /\/(antialias|editor|evenes|export|motion|road-sample|routing|samples|story)\.spec\.ts$/;

export default defineConfig({
  testDir: "./tests",
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  projects:
    process.env.CI && process.platform === "linux"
      ? [
          { name: "chromium", testIgnore: videoSpecs },
          { name: "chrome", testMatch: videoSpecs, use: { channel: "chrome" } },
        ]
      : undefined,
  workers: 1,
  timeout: 180000,
  expect: { timeout: 60000 },
  use: {
    trace: process.env.CI ? "retain-on-failure" : "off",
    baseURL: "http://127.0.0.1:4173",
    channel:
      process.env.CI && process.platform === "darwin" ? "chrome" : "chromium",
    launchOptions: { args: ["--enable-unsafe-swiftshader"] },
  },
  webServer: {
    command: "npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 90000,
  },
});
