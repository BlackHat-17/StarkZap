/**
 * Proof router — exposes GET /proof/:tx_id
 *
 * Returns a Merkle inclusion proof for the given transaction.
 * Requirements: 15.1, 15.2, 15.3
 */

import { Router, Request, Response } from 'express';
import { getProof } from '../services/proof.service';

const router = Router();

/**
 * GET /proof/:tx_id
 *
 * Response (not anchored):
 *   { anchored: false }
 *
 * Response (anchored):
 *   {
 *     anchored: true,
 *     tx_commitment: string,
 *     batch_id: number,
 *     proof: string[],
 *     root: string
 *   }
 */
router.get('/:tx_id', async (req: Request, res: Response) => {
  const { tx_id } = req.params;

  try {
    const result = await getProof(tx_id);
    res.json(result);
  } catch (err) {
    console.error('[ProofRouter] Error generating proof:', (err as Error).message);
    res.status(500).json({ error: 'Failed to generate proof' });
  }
});

export default router;
