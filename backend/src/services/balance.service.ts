import { query } from '../db/client';

/**
 * BalanceService — derives user balance from committed ledger entries.
 *
 * Requirements: 9.1, 9.2, 9.3
 */
export class BalanceService {
  /**
   * Computes the balance for a given user as:
   *   SUM(credits) - SUM(debits) over all committed ledger entries.
   *
   * Returns 0 if the user has no committed entries.
   */
  async getBalance(user_id: string): Promise<number> {
    const result = await query<{ balance: string | null }>(
      `SELECT SUM(
         CASE WHEN le.type = 'credit' THEN le.amount ELSE -le.amount END
       ) AS balance
       FROM ledger_entries le
       JOIN ledger_transactions lt ON le.tx_id = lt.tx_id
       WHERE le.user_id = $1
         AND lt.status = 'committed'`,
      [user_id]
    );

    const raw = result.rows[0]?.balance;
    return raw !== null && raw !== undefined ? parseFloat(raw) : 0;
  }
}

export const balanceService = new BalanceService();
