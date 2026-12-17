// Mini-bank REST API: the system under test.
// Endpoints are documented in API.md.
import express from 'express';
import { randomUUID, createHash } from 'node:crypto';
import { db, inTransaction } from './db.js';

const PORT = Number(process.env.PORT ?? 3000);
const USERNAME = process.env.BANK_USER ?? 'tester';
const PASSWORD = process.env.BANK_PASSWORD ?? 'secret';
const CURRENCIES = ['PLN', 'EUR', 'USD'];
const MAX_AMOUNT_CENTS = 1_000_000_00; // 1,000,000.00 per operation

const app = express();
app.use(express.json());

// ---------- helpers ----------

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const validation = (message) => new ApiError(400, 'VALIDATION_ERROR', message);
const notFound = (what) => new ApiError(404, 'NOT_FOUND', `${what} not found`);

/**
 * Converts an amount like 10.5 to cents (1050).
 * Rejects non-numbers, more than 2 decimal places and values out of range.
 */
function toCents(value, field, { allowZero = false } = {}) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw validation(`${field} must be a number`);
  }
  const cents = Math.round(value * 100);
  if (Math.abs(value * 100 - cents) > 1e-6) {
    throw validation(`${field} must have at most 2 decimal places`);
  }
  if (cents < 0 || (cents === 0 && !allowZero)) {
    throw validation(`${field} must be ${allowZero ? 'zero or positive' : 'positive'}`);
  }
  if (cents > MAX_AMOUNT_CENTS) {
    throw validation(`${field} must not exceed ${MAX_AMOUNT_CENTS / 100}`);
  }
  return cents;
}

const fromCents = (cents) => cents / 100;

function accountDto(row) {
  return {
    id: row.id,
    owner: row.owner,
    currency: row.currency,
    balance: fromCents(row.balance_cents),
    createdAt: row.created_at,
  };
}

function transferDto(row) {
  return {
    id: row.id,
    fromAccountId: row.from_account_id,
    toAccountId: row.to_account_id,
    amount: fromCents(row.amount_cents),
    currency: row.currency,
    description: row.description,
    createdAt: row.created_at,
  };
}

const getAccountRow = (id) => db.prepare('SELECT * FROM accounts WHERE id = ?').get(id);
const getTransferRow = (id) => db.prepare('SELECT * FROM transfers WHERE id = ?').get(id);

// ---------- auth ----------

const tokens = new Set();

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

app.post('/auth/token', (req, res) => {
  const { username, password } = req.body ?? {};
  if (username !== USERNAME || password !== PASSWORD) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid username or password');
  }
  const token = randomUUID();
  tokens.add(token);
  res.json({ token, tokenType: 'Bearer' });
});

// Every route below this line requires "Authorization: Bearer <token>".
app.use((req, _res, next) => {
  const [scheme, token] = (req.get('Authorization') ?? '').split(' ');
  if (scheme !== 'Bearer' || !tokens.has(token)) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Missing or invalid bearer token');
  }
  next();
});

// ---------- accounts ----------

app.post('/accounts', (req, res) => {
  const { owner, currency, initialBalance = 0 } = req.body ?? {};
  if (typeof owner !== 'string' || owner.trim() === '') {
    throw validation('owner is required');
  }
  if (!CURRENCIES.includes(currency)) {
    throw validation(`currency must be one of ${CURRENCIES.join(', ')}`);
  }
  const balanceCents = toCents(initialBalance, 'initialBalance', { allowZero: true });

  const id = randomUUID();
  db.prepare(
    'INSERT INTO accounts (id, owner, currency, balance_cents, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, owner.trim(), currency, balanceCents, new Date().toISOString());

  res.status(201).json(accountDto(getAccountRow(id)));
});

app.get('/accounts', (req, res) => {
  const { owner } = req.query;
  const rows =
    typeof owner === 'string'
      ? db.prepare('SELECT * FROM accounts WHERE owner = ? ORDER BY created_at').all(owner)
      : db.prepare('SELECT * FROM accounts ORDER BY created_at').all();
  res.json(rows.map(accountDto));
});

app.get('/accounts/:id', (req, res) => {
  const row = getAccountRow(req.params.id);
  if (!row) throw notFound('Account');
  res.json(accountDto(row));
});

app.delete('/accounts/:id', (req, res) => {
  const result = db.prepare('DELETE FROM accounts WHERE id = ?').run(req.params.id);
  if (result.changes === 0) throw notFound('Account');
  res.status(204).end();
});

app.post('/accounts/:id/deposits', (req, res) => {
  const amountCents = toCents(req.body?.amount, 'amount');
  const row = inTransaction(() => {
    const account = getAccountRow(req.params.id);
    if (!account) throw notFound('Account');
    db.prepare('UPDATE accounts SET balance_cents = balance_cents + ? WHERE id = ?').run(
      amountCents,
      account.id
    );
    return getAccountRow(account.id);
  });
  res.status(201).json(accountDto(row));
});

app.get('/accounts/:id/transfers', (req, res) => {
  if (!getAccountRow(req.params.id)) throw notFound('Account');
  const rows = db
    .prepare(
      'SELECT * FROM transfers WHERE from_account_id = ? OR to_account_id = ? ORDER BY created_at'
    )
    .all(req.params.id, req.params.id);
  res.json(rows.map(transferDto));
});

// ---------- transfers ----------

app.post('/transfers', (req, res) => {
  const { fromAccountId, toAccountId, amount, description = null } = req.body ?? {};
  if (typeof fromAccountId !== 'string' || typeof toAccountId !== 'string') {
    throw validation('fromAccountId and toAccountId are required');
  }
  if (fromAccountId === toAccountId) {
    throw validation('Cannot transfer to the same account');
  }
  const amountCents = toCents(amount, 'amount');

  // Idempotency: the same key with the same body returns the original transfer.
  const idempotencyKey = req.get('Idempotency-Key') ?? null;
  const requestHash = createHash('sha256')
    .update(JSON.stringify({ fromAccountId, toAccountId, amountCents, description }))
    .digest('hex');

  if (idempotencyKey) {
    const existing = db
      .prepare('SELECT * FROM transfers WHERE idempotency_key = ?')
      .get(idempotencyKey);
    if (existing) {
      if (existing.request_hash !== requestHash) {
        throw new ApiError(
          409,
          'IDEMPOTENCY_KEY_REUSED',
          'Idempotency-Key was already used with a different request'
        );
      }
      res.set('Idempotent-Replayed', 'true');
      return res.status(201).json(transferDto(existing));
    }
  }

  const row = inTransaction(() => {
    const from = getAccountRow(fromAccountId);
    const to = getAccountRow(toAccountId);
    if (!from) throw notFound('Source account');
    if (!to) throw notFound('Destination account');
    if (from.currency !== to.currency) {
      throw new ApiError(422, 'CURRENCY_MISMATCH', 'Accounts have different currencies');
    }
    if (from.balance_cents < amountCents) {
      throw new ApiError(422, 'INSUFFICIENT_FUNDS', 'Insufficient funds');
    }

    db.prepare('UPDATE accounts SET balance_cents = balance_cents - ? WHERE id = ?').run(
      amountCents,
      from.id
    );
    db.prepare('UPDATE accounts SET balance_cents = balance_cents + ? WHERE id = ?').run(
      amountCents,
      to.id
    );

    const id = randomUUID();
    db.prepare(
      `INSERT INTO transfers
         (id, from_account_id, to_account_id, amount_cents, currency, description,
          idempotency_key, request_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      from.id,
      to.id,
      amountCents,
      from.currency,
      description,
      idempotencyKey,
      requestHash,
      new Date().toISOString()
    );
    return getTransferRow(id);
  });

  res.status(201).json(transferDto(row));
});

app.get('/transfers/:id', (req, res) => {
  const row = getTransferRow(req.params.id);
  if (!row) throw notFound('Transfer');
  res.json(transferDto(row));
});

// ---------- errors ----------

app.use((_req, _res) => {
  throw notFound('Route');
});

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message } });
  }
  if (err.type === 'entity.parse.failed') {
    return res
      .status(400)
      .json({ error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON' } });
  }
  console.error(err);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
});

app.listen(PORT, () => console.log(`mini-bank API listening on http://localhost:${PORT}`));
