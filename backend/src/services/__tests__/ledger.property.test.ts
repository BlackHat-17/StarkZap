/**
 * Property-based tests for LedgerService double-entry invariant.
 *
 * Property 1: For every committed transaction, exactly one debit entry and one
 *             credit entry exist with equal amounts.
 *
 * Validates: Requirements 8.3, 8.4
 */

import * as fc from 'fast-check';
import { LedgerService } from '../ledger.service';

// ---------------------------------------------------------------------------
// Mock the db/client module
// ---------------------------------------------------------------------------
jest.mock('../../db/client', () => ({
  withTransaction: jest.fn(),
  query: jest.fn(),
}));

import { withTransaction, query } from '../../db/client';

const mockWithTransaction = withTransaction as jest.MockedFunction<typeof withTransaction>;
const mockQuery = query as jest.MockedFunction<typeof query>;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a mock PoolClient whose .query() records every call. */
function buildMockClient() {
  const calls: Array<{ sql: string; params: unknown[] }> = [];
  const client = {
    query: jest.fn(async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params: params ?? [] });
      return { rows: [], rowCount: 1 };
    }),
  };
  return { client, calls };
}

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

const uuidArb = fc.uuid();

const amountArb = fc
  .integer({ min: 1, max: 10_000_000 }) // positive integer paise/cents
  .map((n) => n / 100); // convert to decimal amount

const nonceArb = fc.nat({ max: 1_000_000 });

const signatureArb = fc.hexaString({ minLength: 64, maxLength: 128 });

const txParamsArb = fc.record({
  tx_id: uuidArb,
  sender_id: uuidArb,
  receiver_id: uuidArb,
  amount: amountArb,
  device_id: fc.string({ minLength: 1, maxLength: 64 }),
  nonce: nonceArb,
  signature: signatureArb,
  tx_commitment: fc.hexaString({ minLength: 64, maxLength: 64 }),
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('LedgerService — double-entry invariant (Property 1)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  /**
   * Property 1: For every committed transaction, exactly one debit entry and
   * one credit entry exist with equal amounts.
   *
   * Validates: Requirements 8.3, 8.4
   */
  it('Property 1: createTransaction issues exactly one debit and one credit entry, both with the transaction amount', async () => {
    await fc.assert(
      fc.asyncProperty(txParamsArb, async (params) => {
        const { client, calls } = buildMockClient();

        // Wire withTransaction to call the callback with our mock client
        mockWithTransaction.mockImplementationOnce(async (fn) => {
          return fn(client as any);
        });

        const service = new LedgerService();
        await service.createTransaction(params);

        // --- Assertion 1: exactly 3 queries were issued ---
        expect(calls).toHaveLength(3);

        // --- Assertion 2: first query inserts into ledger_transactions ---
        const [txInsert, debitInsert, creditInsert] = calls;
        expect(txInsert.sql).toMatch(/INSERT INTO ledger_transactions/i);

        // --- Assertion 3: second query inserts a debit entry ---
        expect(debitInsert.sql).toMatch(/INSERT INTO ledger_entries/i);
        expect(debitInsert.sql).toMatch(/'debit'/i);

        // --- Assertion 4: third query inserts a credit entry ---
        expect(creditInsert.sql).toMatch(/INSERT INTO ledger_entries/i);
        expect(creditInsert.sql).toMatch(/'credit'/i);

        // --- Assertion 5: both entries carry the same amount as the transaction ---
        // The amount is the 4th positional parameter ($4) in both entry inserts.
        // params array layout: [entry_id, tx_id, user_id, amount, device_id, nonce, signature]
        const debitAmount = debitInsert.params[3];
        const creditAmount = creditInsert.params[3];

        expect(debitAmount).toBe(params.amount);
        expect(creditAmount).toBe(params.amount);
        expect(debitAmount).toBe(creditAmount);

        // --- Assertion 6: debit entry is for the sender, credit for the receiver ---
        expect(debitInsert.params[2]).toBe(params.sender_id);
        expect(creditInsert.params[2]).toBe(params.receiver_id);
      }),
      { numRuns: 100 }
    );
  });
});
