import { defineConfig } from "@playwright/test";

// Requires the Firebase emulators (project demo-firesign) with seeded accounts:
// see the "e2e" script in package.json.
export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  expect: { timeout: 20_000 }, // emulated functions can cold-start slowly
  workers: 1,
  use: { baseURL: "http://localhost:5180", channel: process.env.PLAYWRIGHT_CHANNEL, trace: "off", screenshot: "only-on-failure" },
  webServer: { command: "npm run dev -- --port 5180 --strictPort", url: "http://localhost:5180", reuseExistingServer: false },
});
