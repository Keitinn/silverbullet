import { defineConfig, devices } from "@playwright/test";

// Keep this suite separate from the upstream English fixtures and their
// global setup, which requires a debug build in addition to the release.
export default defineConfig({
  testDir: "./e2e/ja",
  timeout: 120_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: "list",
  outputDir: "./test-results/ja",
  use: {
    ...devices["Desktop Chrome"],
    viewport: { width: 1280, height: 850 },
    launchOptions: {
      executablePath: process.env.CHROMIUM || undefined,
      args: ["--disable-dev-shm-usage"],
    },
  },
});
