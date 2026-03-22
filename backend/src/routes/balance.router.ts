import { Router, Request, Response } from 'express';
import { balanceService } from '../services/balance.service';

const router = Router();

/**
 * GET /:user_id
 * Returns the computed balance in INR for the given user.
 * Requirements: 9.1, 9.2, 9.3
 */
router.get('/:user_id', async (req: Request, res: Response) => {
  const { user_id } = req.params;

  try {
    const balance_inr = await balanceService.getBalance(user_id);
    res.json({ user_id, balance_inr });
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve balance' });
  }
});

export default router;
