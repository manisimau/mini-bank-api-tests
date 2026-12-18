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

test("creates account with initial balance", async ({ request }) => {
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
