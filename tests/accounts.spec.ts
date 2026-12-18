import { test, expect } from "@playwright/test";

let token: string;
const createdIds: string[] = [];

test.beforeEach(async ({ request }) => {
  const getToken = await request.post("/auth/token", {
    data: { username: "tester", password: "secret" },
  });
  token = (await getToken.json()).token;
});

test.afterEach(async ({ request }) => {
  for (const id of createdIds) {
    await request.delete(`/accounts/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  }
  createdIds.length = 0;
});

test("TC-001 creates account with initial balance", async ({ request }) => {
  const response = await request.post("/accounts", {
    headers: { Authorization: `Bearer ${token}` },
    data: { owner: "Will", currency: "PLN", initialBalance: 100 },
  });
  const body = await response.json();
  createdIds.push(body.id);
  expect(response.status()).toBe(201);
  expect(body).toEqual({
    id: expect.any(String),
    owner: "Will",
    currency: "PLN",
    balance: 100,
    createdAt: expect.any(String),
  });
  const getResponse = await request.get(`/accounts/${body.id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(getResponse.status()).toBe(200);
  expect(await getResponse.json()).toEqual(body);
});

test("TC-002 creates account without initialBalance defaults to 0", async ({
  request,
}) => {
  const response = await request.post("/accounts", {
    headers: { Authorization: `Bearer ${token}` },
    data: { owner: "Will", currency: "EUR" },
  });
  const body = await response.json();
  createdIds.push(body.id);
  expect(response.status()).toBe(201);
  expect(body).toEqual({
    id: expect.any(String),
    owner: "Will",
    currency: "EUR",
    balance: 0,
    createdAt: expect.any(String),
  });
  const getResponse = await request.get(`/accounts/${body.id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(getResponse.status()).toBe(200);
  expect(await getResponse.json()).toEqual(body);
});

test("TC-006 rejects missing owner", async ({ request }) => {
  const response = await request.post("/accounts", {
    headers: { Authorization: `Bearer ${token}` },
    data: { currency: "PLN" },
  });
  const body = await response.json();
  createdIds.push(body.id);
  expect(response.status()).toBe(400);
  expect(body).toEqual({
    error: {
      code: "VALIDATION_ERROR",
      message: expect.any(String),
    },
  });
});

test("TC-007 rejects unsupported currency", async ({ request }) => {
  const response = await request.post("/accounts", {
    headers: { Authorization: `Bearer ${token}` },
    data: { owner: "Will", currency: "GBP" },
  });
  const body = await response.json();
  createdIds.push(body.id);
  expect(response.status()).toBe(400);
  expect(body).toEqual({
    error: {
      code: "VALIDATION_ERROR",
      message: expect.any(String),
    },
  });
});
