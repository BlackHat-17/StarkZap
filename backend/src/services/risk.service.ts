import { query } from '../db/client';

/**
 * RiskEngine — evaluates transaction velocity and amount thresholds.
 *
 * Requirements: 11.1, 11.2, 11.3, 11.4, 11.5
 */
export class RiskEngine {
  private get maxVelocity(): number {
    return parseInt(process.env.RISK_MAX_VELOCITY ?? '5', 10);
  }

  private get maxAmount(): number {
    return parseInt(process.env.RISK_MAX_AMOUNT ?? '100000', 10);
  }

  /**
   * Evaluate a transaction for risk.
   *
   * @param device_id - The device initiating the transaction
   * @param amount    - The transaction amount in INR
   * @returns "allow" if both checks pass, "hold" if either threshold is exceeded
   */
  async evaluate(device_id: string, amount: number): Promise<'allow' | 'hold'> {
    // Amount check (Req 11.2, 11.4)
    if (amount > this.maxAmount) {
      return 'hold';
    }

    // Velocity check: count transactions from this device in the last 1 second (Req 11.1, 11.3)
    const result = await query<{ count: string }>(
      `SELECT COUNT(*) AS count
       FROM ledger_transactions lt
       JOIN ledger_entries le ON le.tx_id = lt.tx_id AND le.type = 'debit'
       WHERE le.device_id = $1
         AND lt.created_at >= NOW() - INTERVAL '1 second'`,
      [device_id]
    );

    const velocity = parseInt(result.rows[0]?.count ?? '0', 10);

    if (velocity > this.maxVelocity) {
      return 'hold';
    }

    // Req 11.5: neither threshold exceeded
    return 'allow';
  }
}

export const riskEngine = new RiskEngine();
