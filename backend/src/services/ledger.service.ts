import { v4 as uuidv4 } from 'uuid';
import { withTransaction, query } from '../db/client';

export interface CreateTransactionParams {
  tx_id: string;
  sender_id: string;
  receiver_id: string;
  amount: number;
  device_id: string;
  nonce: number;
  signature: string;
  tx_commitment: string;
}

/**
 * LedgerService — append-only double-entry ledger writes.
 *
 * Requirements: 8.1, 8.2, 8.3, 8.4, 8.5
 */
export class LedgerService {
  /**
   * Atomically creates a ledger_transaction (status='pending') plus one debit
   * entry for the sender and one credit entry for the receiver.
   *
   * BEGIN → INSERT ledger_transactions → INSERT debit entry → INSERT credit entry → COMMIT
   */
  async createTransaction(params: CreateTransactionParams): Promise<void> {
    const {
      tx_id,
      sender_id,
      receiver_id,
      amount,
      device_id,
      nonce,
      signature,
      tx_commitment,
    } = params;

    await withTransaction(async (client) => {
      // Insert the ledger transaction with status='pending'
      await client.query(
        `INSERT INTO ledger_transactions
           (tx_id, sender_id, receiver_id, amount, status, tx_commitment, created_at)
         VALUES ($1, $2, $3, $4, 'pending', $5, NOW())`,
        [tx_id, sender_id, receiver_id, amount, tx_commitment]
      );

      // Insert debit entry for sender
      await client.query(
        `INSERT INTO ledger_entries
           (entry_id, tx_id, user_id, type, amount, device_id, nonce, signature)
         VALUES ($1, $2, $3, 'debit', $4, $5, $6, $7)`,
        [uuidv4(), tx_id, sender_id, amount, device_id, nonce, signature]
      );

      // Insert credit entry for receiver
      await client.query(
        `INSERT INTO ledger_entries
           (entry_id, tx_id, user_id, type, amount, device_id, nonce, signature)
         VALUES ($1, $2, $3, 'credit', $4, $5, $6, $7)`,
        [uuidv4(), tx_id, receiver_id, amount, device_id, nonce, signature]
      );
    });
  }

  /**
   * Transitions a ledger_transaction from 'pending' to 'committed'.
   * Only updates if current status is 'pending' to prevent invalid transitions.
   */
  async commitTransaction(tx_id: string): Promise<void> {
    const result = await query(
      `UPDATE ledger_transactions
       SET status = 'committed'
       WHERE tx_id = $1 AND status = 'pending'`,
      [tx_id]
    );

    if (result.rowCount === 0) {
      throw new Error(
        `Cannot commit transaction ${tx_id}: not found or not in 'pending' status`
      );
    }
  }

  /**
   * Transitions a ledger_transaction to 'rolled_back'.
   * Only updates if current status is 'pending'.
   */
  async rollbackTransaction(tx_id: string): Promise<void> {
    const result = await query(
      `UPDATE ledger_transactions
       SET status = 'rolled_back'
       WHERE tx_id = $1 AND status = 'pending'`,
      [tx_id]
    );

    if (result.rowCount === 0) {
      throw new Error(
        `Cannot roll back transaction ${tx_id}: not found or not in 'pending' status`
      );
    }
  }
}

export const ledgerService = new LedgerService();
