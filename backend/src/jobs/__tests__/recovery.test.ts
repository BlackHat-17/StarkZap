/**
 * Unit tests for RecoveryJob locking behaviour.
 *
 * Validates: Requirements 10.2, 10.3, 10.4
 *
 * Strategy
 * --------
 * The recovery job is not exported directly — only `startRecoveryJob` is.
 * We control timing with jest.useFakeTimers() and drive the internal
 * `recoverPendingTransactions` logic by mocking `../../db/client` so that
 * `query` returns whatever rows we need.
 *
 * The locking test (Req 10.2) simulates two concurrent workers by making
 * the UPDATE … RETURNING * query return a row for the first call and an
 * empty result for the second call, then asserting that
 * `commitTransaction` is called exactly once.
 */

import { startRecoveryJob } from '../recovery.job';

// ── Mocks ────────────────────────────────────────────────────────────────────

jest.mock('../../db/client', () => ({
  query: jest.fn(),
}));

jest.mock('../../services/ledger.service', () => ({
  ledgerService: {
    commitTransaction: jest.fn(),
    rollbackTransaction: jest.fn(),
  },
}));

// Pull the mocked references after jest.mock() calls
import { query } from '../../db/client';
import { ledgerService } from '../../services/ledger.service';

const mockQuery = query as jest.MockedFunction<typeof query>;
const mockCommit = ledgerService.commitTransaction as jest.MockedFunction<
  typeof ledgerService.commitTransaction
>;
const mockRollback = ledgerService.rollbackTransaction as jest.MockedFunction<
  typeof ledgerService.rollbackTransaction
>;

// ── Helpers ──────────────────────────────────────────────────────────────────

/** A minimal ledger_transactions row returned by the claim UPDATE. */
function makeTxRow(tx_id: string, createdSecondsAgo = 0) {
  return {
    tx_id,
    status: 'pending',
    claimed_by: null,
    claimed_at: null,
    created_at: new Date(Date.now() - createdSecondsAgo * 1_000),
  };
}

/** Shorthand: query returns the given rows (used for the claim UPDATE). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function claimReturns(rows: any[]) {
  return { rows, rowCount: rows.length } as any;
}

/** Shorthand: query returns a COUNT result. */
function countReturns(n: number) {
  return { rows: [{ count: String(n) }], rowCount: 1 } as any;
}

// ── Tests ────────────────────────────────────────────────────────────────────

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
});

afterEach(() => {
  jest.useRealTimers();
});

// ── 1. Locking: only one worker commits the same tx (Req 10.2) ───────────────
//
// The UPDATE … WHERE claimed_by IS NULL RETURNING * is the atomic gate.
// We simulate two concurrent workers by running two recovery ticks back-to-back
// where:
//   - Tick 1 (Worker A): claim UPDATE returns the row → proceeds to commit
//   - Tick 2 (Worker B): claim UPDATE returns nothing  → does nothing
//
// This mirrors the real DB behaviour: once Worker A sets claimed_by, the
// WHERE predicate excludes the row from Worker B's UPDATE.

describe('Recovery locking — only one worker claims a transaction', () => {
  it('calls commitTransaction exactly once when two ticks race for the same tx_id', async () => {
    const TX_ID = 'tx-lock-test-001';

    // Tick 1 (Worker A): claim returns the row, entry count = 2 → commit
    // Tick 2 (Worker B): claim returns nothing → no further queries
    mockQuery
      .mockResolvedValueOnce(claimReturns([makeTxRow(TX_ID)])) // Tick 1 claim
      .mockResolvedValueOnce(countReturns(2))                   // Tick 1 entry count
      .mockResolvedValueOnce(claimReturns([]))                  // Tick 2 claim → empty
      ;

    mockCommit.mockResolvedValue(undefined);

    const handle = startRecoveryJob(100);

    // Fire tick 1
    jest.advanceTimersByTime(110);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    // Fire tick 2
    jest.advanceTimersByTime(110);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    clearInterval(handle);

    // commitTransaction must have been called exactly once for TX_ID
    expect(mockCommit).toHaveBeenCalledTimes(1);
    expect(mockCommit).toHaveBeenCalledWith(TX_ID);
    expect(mockRollback).not.toHaveBeenCalled();
  });
});

// ── 2. Both ledger entries exist → commit (Req 10.3) ─────────────────────────

describe('Recovery resolution — both entries present', () => {
  it('calls commitTransaction when entry count is 2', async () => {
    const TX_ID = 'tx-commit-test-001';

    mockQuery
      .mockResolvedValueOnce(claimReturns([makeTxRow(TX_ID)]))
      .mockResolvedValueOnce(countReturns(2));

    mockCommit.mockResolvedValue(undefined);

    const handle = startRecoveryJob(100);
    jest.advanceTimersByTime(150);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    clearInterval(handle);

    expect(mockCommit).toHaveBeenCalledTimes(1);
    expect(mockCommit).toHaveBeenCalledWith(TX_ID);
    expect(mockRollback).not.toHaveBeenCalled();
  });
});

// ── 3. Entries missing + retries exceeded → rollback (Req 10.4) ──────────────

describe('Recovery resolution — entries missing, retries exceeded', () => {
  it('calls rollbackTransaction when entries are missing and tx is old enough', async () => {
    const TX_ID = 'tx-rollback-test-001';

    // Transaction created 120 seconds ago → estimatedRetries = floor(120/30) = 4 ≥ 3
    mockQuery
      .mockResolvedValueOnce(claimReturns([makeTxRow(TX_ID, 120)]))
      .mockResolvedValueOnce(countReturns(0));

    mockRollback.mockResolvedValue(undefined);

    const handle = startRecoveryJob(100);
    jest.advanceTimersByTime(150);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    clearInterval(handle);

    expect(mockRollback).toHaveBeenCalledTimes(1);
    expect(mockRollback).toHaveBeenCalledWith(TX_ID);
    expect(mockCommit).not.toHaveBeenCalled();
  });
});

// ── 4. Entries missing but retries NOT exceeded → neither commit nor rollback ─

describe('Recovery resolution — entries missing, retries not exceeded', () => {
  it('calls neither commitTransaction nor rollbackTransaction when tx is recent', async () => {
    const TX_ID = 'tx-pending-test-001';

    // Transaction created only 10 seconds ago → estimatedRetries = floor(10/30) = 0 < 3
    mockQuery
      .mockResolvedValueOnce(claimReturns([makeTxRow(TX_ID, 10)]))
      .mockResolvedValueOnce(countReturns(0));

    const handle = startRecoveryJob(100);
    jest.advanceTimersByTime(150);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    clearInterval(handle);

    expect(mockCommit).not.toHaveBeenCalled();
    expect(mockRollback).not.toHaveBeenCalled();
  });
});
