import { Router, Request, Response } from 'express';
import { query } from '../db/client';

const router = Router();

/**
 * GET /transactions/:user_id
 * Returns all transactions where the user is sender or receiver, newest first.
 */
router.get('/:user_id', async (req: Request, res: Response) => {
  const { user_id } = req.params;
  try {
    const result = await query<{
      tx_id: string;
      sender_id: string;
      receiver_id: string;
      amount: string;
      status: string;
      created_at: string;
    }>(
      `SELECT tx_id, sender_id, receiver_id, amount, status, created_at
         FROM ledger_transactions
        WHERE sender_id = $1 OR receiver_id = $1
        ORDER BY created_at DESC
        LIMIT 50`,
      [user_id]
    );
    res.json({ transactions: result.rows });
  } catch {
    res.status(500).json({ error: 'Failed to fetch transactions' });
  }
});

export default router;
