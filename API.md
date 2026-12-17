# Mini-bank API

Base URL: `http://localhost:3000`. JSON in, JSON out.

Start: `npm start`. Env vars: `PORT` (3000), `DB_PATH` (`data/bank.db`, or `:memory:`), `BANK_USER` / `BANK_PASSWORD` (`tester` / `secret`).

Money: amounts are JSON numbers with **at most 2 decimal places**, stored internally as integer cents. Max per operation: `1000000`.

Errors always look like:

```json
{
  "error": { "code": "VALIDATION_ERROR", "message": "amount must be positive" }
}
```

## Auth

| Method | Path          | Body                     | Success                              | Errors                    |
| ------ | ------------- | ------------------------ | ------------------------------------ | ------------------------- |
| GET    | `/health`     | –                        | 200 `{ status: "ok" }`               | –                         |
| POST   | `/auth/token` | `{ username, password }` | 200 `{ token, tokenType: "Bearer" }` | 401 `INVALID_CREDENTIALS` |

Every endpoint below needs `Authorization: Bearer <token>`, otherwise **401 `UNAUTHORIZED`**.

## Accounts

| Method | Path                      | Body                                                                | Success                          | Errors                 |
| ------ | ------------------------- | ------------------------------------------------------------------- | -------------------------------- | ---------------------- |
| POST   | `/accounts`               | `{ owner, currency: "PLN" \| "EUR" \| "USD", initialBalance? = 0 }` | 201 account                      | 400 `VALIDATION_ERROR` |
| GET    | `/accounts`               | query `?owner=` (optional, exact match)                             | 200 account[] (oldest first)     | –                      |
| GET    | `/accounts/:id`           | –                                                                   | 200 account                      | 404 `NOT_FOUND`        |
| DELETE | `/accounts/:id`           | –                                                                   | 204 (also deletes its transfers) | 404 `NOT_FOUND`        |
| POST   | `/accounts/:id/deposits`  | `{ amount }`                                                        | 201 account (new balance)        | 400, 404               |
| GET    | `/accounts/:id/transfers` | –                                                                   | 200 transfer[]                   | 404                    |

Account: `{ id, owner, currency, balance, createdAt }`

## Transfers

| Method | Path             | Body                                                   | Success      | Errors    |
| ------ | ---------------- | ------------------------------------------------------ | ------------ | --------- |
| POST   | `/transfers`     | `{ fromAccountId, toAccountId, amount, description? }` | 201 transfer | see below |
| GET    | `/transfers/:id` | –                                                      | 200 transfer | 404       |

Transfer: `{ id, fromAccountId, toAccountId, amount, currency, description, createdAt }`

`POST /transfers` errors:

| Status | Code                     | When                                                                         |
| ------ | ------------------------ | ---------------------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR`       | missing ids, same account, amount ≤ 0, > 2 decimals, > 1000000, not a number |
| 404    | `NOT_FOUND`              | source or destination account does not exist                                 |
| 422    | `CURRENCY_MISMATCH`      | accounts have different currencies                                           |
| 422    | `INSUFFICIENT_FUNDS`     | amount > source balance                                                      |
| 409    | `IDEMPOTENCY_KEY_REUSED` | same `Idempotency-Key`, different body                                       |

**Idempotency:** send header `Idempotency-Key: <any unique string>`. Repeating the same request with the same key returns the original transfer (201, header `Idempotent-Replayed: true`) and does **not** move money again.

Invalid JSON body → 400 `INVALID_JSON`. Unknown route → 404.
