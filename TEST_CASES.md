# Test cases: accounts and deposits

Source of expected results: [API.md](API.md).

## Positive

| # | Title | Request | Status | Oracle |
|---|---|---|---|---|
| 1 | creates account with initial balance | `POST /accounts { owner: "Ann", currency: "PLN", initialBalance: 100 }` | 201 | body = `{ id, owner, currency, balance: 100, createdAt }`, `GET /accounts/:id` returns the same |
| 2 | creates account without initialBalance defaults to 0 | `POST /accounts { owner: "Ann", currency: "EUR" }` | 201 | `balance = 0`, `currency = "EUR"` |
| 3 | creates account in USD | `POST /accounts { owner: "Ann", currency: "USD" }` | 201 | `currency = "USD"` |
| 4 | deposit increases balance | `POST /accounts/:id/deposits { amount: 50 }` (balance 100) | 201 | `balance = 150`, `GET /accounts/:id` shows 150 |
| 5 | deletes account with its transfers | `DELETE /accounts/:id` (account has a transfer) | 204 | `GET /accounts/:id` → 404 `NOT_FOUND`, `GET /transfers/:transferId` → 404 |

## Negative

| # | Title | Request | Status | Oracle |
|---|---|---|---|---|
| 6 | rejects missing owner | `POST /accounts { currency: "PLN" }` | 400 | `VALIDATION_ERROR` in `{ error: { code, message } }` format |
| 7 | rejects unsupported currency | `POST /accounts { owner: "Ann", currency: "GBP" }` | 400 | `VALIDATION_ERROR` |
| 8 | rejects non-number amount | `POST /accounts/:id/deposits { amount: "10" }` | 400 | `VALIDATION_ERROR`, balance unchanged |
| 9 | rejects request without token | `POST /accounts` without `Authorization` | 401 | `UNAUTHORIZED`, account not created (`GET /accounts?owner=<unique>` → `[]`) |
| 10 | deposit to non-existent account | `POST /accounts/unknown-id/deposits { amount: 10 }` | 404 | `NOT_FOUND` |

## Boundaries (money)

Each boundary is checked with two values: on the boundary and one minimal step (0.01) beyond it.

| # | Title | Request | Status | Oracle |
|---|---|---|---|---|
| 11 | accepts zero initialBalance / rejects negative | `initialBalance: 0` → `initialBalance: -0.01` | 201 / 400 | balance 0 / `VALIDATION_ERROR` |
| 12 | accepts minimal deposit / rejects zero | `amount: 0.01` → `amount: 0` | 201 / 400 | balance +0.01 / `VALIDATION_ERROR` |
| 13 | accepts 2 decimals / rejects 3 decimals | `amount: 10.25` → `amount: 10.255` | 201 / 400 | balance +10.25 / `VALIDATION_ERROR`, balance unchanged |
| 14 | accepts max per operation / rejects above max | `amount: 1000000` → `amount: 1000000.01` | 201 / 400 | balance +1000000 / `VALIDATION_ERROR` |

## Open questions

- Case 12 checks the exact message `"amount must be positive"`, but the auth tests check `code` and only the shape of `message` (`expect.any(String)`). Pick one rule for all tests.
- Missing case: `owner: "   "` (whitespace only).
