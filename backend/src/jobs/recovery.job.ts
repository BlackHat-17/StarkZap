import { v4 as uuidv4 } from 'uuid';
import { query } from '../db/client';
import { ledgerService } from '../services/ledger.service';

// Worker identity — stable for the lifetime of this process
const WORKER_ID = process.env.WORKER_ID ?? uuidv4();

// How many times a pending tx can be claimed before we give up and roll it back
const RECOVERY_MAX_RETRIES = parseInt(
  process.env.RECOVERY_MAX_RETRIES ?? '3',
  10
);

interface LedgerTransactionRow {
  tx_id: string;
  status: string;
  claimed_by: string | null;
  claimed_at: Date | null;
  created_at: Date;
}

/**
 * Atomically claims stale pending transactions (claimed_at IS NULL or older
 * than 30 s) and resolves them:
 *
 *  - Both ledger entries present  → commit
 *  - Entries missing after N claims → rollback
 *
 * Requirements: 10.1, 10.2, 10.3, 10.4, 10.5
 */
async function recoverPendingTransactions(): Promise<void> {
  // Claim stale rows atomically — only one worker wins per row thanks to the
  // UPDATE … WHERE predicate evaluated under row-level locking.
  const claimResult = await query<LedgerTransactionRow>(
    `UPDATE ledger_transactions
        SET claimed_by = $1,
            claimed_at = NOW()
      WHERE status = 'pending'
        AND (claimed_at IS NULL OR claimed_at < NOW() - INTERVAL '30 seconds')
      RETURNING *`,
    [WORKER_ID]
  );

  const claimed = claimResult.rows;
  if (claimed.length === 0) return;

  for (const tx of claimed) {
    try {
      // Count how many ledger entries exist for this transaction
      const entryResult = await query<{ count: string }>(
        `SELECT COUNT(*) AS count
           FROM ledger_entries
          WHERE tx_id = $1`,
        [tx.tx_id]
      );

      const entryCount = parseInt(entryResult.rows[0]?.count ?? '0', 10);

      if (entryCount === 2) {
        // Both debit and credit entries are present — safe to commit
        await ledgerService.commitTransaction(tx.tx_id);
      } else {
        // Entries are missing.  Use the number of times this row has been
        // re-claimed as a proxy for retry count.  Each recovery tick that
        // picks up this row increments the effective retry count by
        // re-setting claimed_at; we approximate retries by checking how
        // long the transaction has been pending relative to the 30-second
        // window.  A simpler, deterministic approach: roll back immediately
        // when entries are absent and the tx has already been claimed at
        // least once (claimed_by is set), which means at least one full
        // recovery cycle has passed without entries appearing.
        //
        // To honour RECOVERY_MAX_RETRIES we track claim cycles via the age
        // of the transaction: floor((age_seconds) / 30) gives an
        // approximation of how many 30-second windows have elapsed.
        const ageMs =
          Date.now() - (tx.created_at ? new Date(tx.created_at).getTime() : 0);
        const estimatedRetries = Math.floor(ageMs / 30_000);

        if (estimatedRetries >= RECOVERY_MAX_RETRIES) {
          await ledgerService.rollbackTransaction(tx.tx_id);
        }
        // else: leave it pending; the next tick will re-claim and re-check
      }
    } catch (err) {
      // Log and continue — one bad row must not abort the whole recovery pass
      console.error(
        `[RecoveryJob] Failed to resolve tx ${tx.tx_id}:`,
        (err as Error).message
      );
    }
  }
}

/**
 * Start the recovery job on a fixed interval.
 *
 * @param intervalMs  How often to run the recovery pass (milliseconds).
 * @returns The interval handle (can be passed to clearInterval to stop).
 */
export function startRecoveryJob(intervalMs: number): NodeJS.Timeout {
  console.log(
    `[RecoveryJob] Starting — worker=${WORKER_ID}, interval=${intervalMs}ms, maxRetries=${RECOVERY_MAX_RETRIES}`
  );
  return setInterval(() => {
    recoverPendingTransactions().catch((err) => {
      console.error('[RecoveryJob] Unhandled error in recovery tick:', err);
    });
  }, intervalMs);
}
