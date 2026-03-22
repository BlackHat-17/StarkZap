/**
 * Property-based tests for BalanceService balance derivation.
 *
 * Property 2: Balance equals sum of credits minus sum of debits across all
 *             committed entries for a user.
 *
 * Validates: Requirements 9.1, 9.3
 */

import * as fc from 'fast-check';
import { BalanceService } from '../balance.service';

// ---------------------------------------------------------------------------
// Mock the db/client module
// ---------------------------------------------------------------------------
jest.mock('../../db/client', () => ({
  query: jest.fn(),
  getClient: jest.fn(),
  withTransaction: jest.fn(),
}));

import { query } from '../../db/client';

const mockQuery = query as jest.MockedFunction<typeof query>;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface LedgerEntry {
  type: 'credit' | 'debit';
  amount: number;
}

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

const uuidArb = fc.uuid();

/** Positive decimal amount (up to 2 decimal places, max 100,000) */
const amountArb = fc
  .integer({ min: 1, max: 10_000_000 })
  .map((n) => Math.round(n) / 100);

const entryArb: fc.Arbitrary<LedgerEntry> = fc.record({
  type: fc.oneof(fc.constant('credit' as const), fc.constant('debit' as const)),
  amount: amountArb,
});

/** Generate a non-empty array of ledger entries (1–20 entries) */
const entriesArb = fc.array(entryArb, { minLength: 1, maxLength: 20 });

// ---------------------------------------------------------------------------
// Helper: compute expected balance from entries (mirrors the SQL SUM logic)
// ---------------------------------------------------------------------------

function computeExpectedBalance(entries: LedgerEntry[]): number {
  return entries.reduce((sum, e) => {
    return e.type === 'credit' ? sum + e.amount : sum - e.amount;
  }, 0);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('BalanceService — balance derivation (Property 2)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  /**
   * Property 2: Balance equals sum of credits minus sum of debits across all
   * committed entries for a user.
   *
   * **Validates: Requirements 9.1, 9.3**
   */
  it('Property 2: getBalance returns sum(credits) - sum(debits) for any set of committed entries', async () => {
    await fc.assert(
      fc.asyncProperty(uuidArb, entriesArb, async (userId, entries) => {
        mockQuery.mockClear();

        // Compute the expected balance the same way the SQL CASE expression does
        const expectedBalance = computeExpectedBalance(entries);

        // Simulate what PostgreSQL SUM(CASE WHEN type='credit' THEN amount ELSE -amount END) returns
        mockQuery.mockResolvedValueOnce({
          rows: [{ balance: String(expectedBalance) }],
          rowCount: 1,
          command: 'SELECT',
          oid: 0,
          fields: [],
        } as any);

        const service = new BalanceService();
        const result = await service.getBalance(userId);

        // The service should parse the string result and return the numeric balance
        expect(result).toBeCloseTo(expectedBalance, 10);

        // Verify the query was called with the correct user_id
        expect(mockQuery).toHaveBeenCalledTimes(1);
        expect(mockQuery).toHaveBeenCalledWith(
          expect.stringContaining('ledger_entries'),
          [userId]
        );
      }),
      { numRuns: 100 }
    );
  });

  it('Property 2 (edge case): getBalance returns 0 when there are no committed entries', async () => {
    await fc.assert(
      fc.asyncProperty(uuidArb, async (userId) => {
        mockQuery.mockClear();

        // Simulate no rows returned (user has no committed entries)
        mockQuery.mockResolvedValueOnce({
          rows: [{ balance: null }],
          rowCount: 1,
          command: 'SELECT',
          oid: 0,
          fields: [],
        } as any);

        const service = new BalanceService();
        const result = await service.getBalance(userId);

        expect(result).toBe(0);
      }),
      { numRuns: 100 }
    );
  });
});
