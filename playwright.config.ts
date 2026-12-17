import { defineConfig } from "@playwright/test";

export default defineConfig({
  webServer: {
    command: "npm run start",
    url: "http://localhost:3000/health",
    reuseExistingServer: !process.env.CI,
    stdout: "ignore",
    stderr: "pipe",
  },
  testDir: "./tests",
  use: {
    // All requests we send go to this API endpoint.
    baseURL: "http://localhost:3000",
  },
});
