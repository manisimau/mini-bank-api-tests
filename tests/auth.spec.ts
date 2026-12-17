import { test, expect } from "@playwright/test";

test("authentication with valid credentials returns a token", async ({
  request,
}) => {
  const loginResponse = await request.post("/auth/token", {
    data: { username: "tester", password: "secret" },
  });
  expect(loginResponse.status()).toBe(200);
  const body = await loginResponse.json();
  expect(body).toEqual({
    token: expect.any(String),
    tokenType: "Bearer",
  });
  const accountsResponse = await request.get("/accounts", {
    headers: {
      Authorization: `Bearer ${body.token}`,
    },
  });
  expect(accountsResponse.status()).toBe(200);
});

test("authentication with invalid credentials returns 401", async ({
  request,
}) => {
  const loginResponse = await request.post("/auth/token", {
    data: { username: "invaliduser", password: "invalidpassword" },
  });
  expect(loginResponse.status()).toBe(401);
  const body = await loginResponse.json();
  expect(body).toEqual({
    error: {
      code: "INVALID_CREDENTIALS",
      message: expect.any(String),
    },
  });
});

test("authentication with missing credentials returns 401", async ({
  request,
}) => {
  const loginResponse = await request.post("/auth/token", {
    data: { username: "", password: "" },
  });
  expect(loginResponse.status()).toBe(401);
  const body = await loginResponse.json();
  expect(body).toEqual({
    error: {
      code: "INVALID_CREDENTIALS",
      message: expect.any(String),
    },
  });
});

test("authentication with missing username returns 401", async ({
  request,
}) => {
  const loginResponse = await request.post("/auth/token", {
    data: { username: "", password: "secret" },
  });
  expect(loginResponse.status()).toBe(401);
  const body = await loginResponse.json();
  expect(body).toEqual({
    error: {
      code: "INVALID_CREDENTIALS",
      message: expect.any(String),
    },
  });
});

test("authentication with missing password returns 401", async ({
  request,
}) => {
  const loginResponse = await request.post("/auth/token", {
    data: { username: "tester", password: "" },
  });
  expect(loginResponse.status()).toBe(401);
  const body = await loginResponse.json();
  expect(body).toEqual({
    error: {
      code: "INVALID_CREDENTIALS",
      message: expect.any(String),
    },
  });
});

test("request without token returns 401", async ({ request }) => {
  const response = await request.get("/accounts");
  expect(response.status()).toBe(401);
  const body = await response.json();
  expect(body).toEqual({
    error: {
      code: "UNAUTHORIZED",
      message: expect.any(String),
    },
  });
});
