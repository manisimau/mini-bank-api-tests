import { test, expect } from "@playwright/test";

test("health check returns ok", async ({ request }) => {
  const response = await request.get("/health"); // 1. send
  expect(response.status()).toBe(200); // 2. check status
  expect(await response.json()).toEqual({ status: "ok" }); // 3. check body
});
