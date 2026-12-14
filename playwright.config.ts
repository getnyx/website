import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end and accessibility tests against the built sites, served the way
 * production serves them (Workers static assets via `wrangler dev`, so _headers,
 * 404 handling and trailing-slash handling match). Build first: `pnpm build`.
 *
 * The demo runs with no API and no nyx serve behind it, so only its own pages
 * and its read-only guard are tested here.
 */
const sites = {
  marketing: { port: 8781, dir: "apps/marketing" },
  benchmark: { port: 8782, dir: "apps/benchmark" },
  demo: { port: 8783, dir: "apps/demo" },
} as const;

export const url = (site: keyof typeof sites, path = "/") => `http://localhost:${sites[site].port}${path}`;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { trace: "retain-on-failure" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      command: "node e2e/snapshot-fixture.mjs",
      url: "http://127.0.0.1:8784/",
    },
    ...Object.values(sites).map((s) => ({
      command: `pnpm --dir ${s.dir} exec wrangler dev --port ${s.port} --inspector-port ${s.port + 1000} --ip 127.0.0.1`
        + (s === sites.demo ? " --var API_URL:http://127.0.0.1:8784" : ""),
      url: `http://localhost:${s.port}/`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    })),
  ],
});
