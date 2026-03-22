import { Router, Request, Response } from 'express';
import { query } from '../db/client';

const router = Router();

interface DeviceRow {
  device_id: string;
  user_id: string;
  public_key: string;
  nonce: string;
  chain_nonce: string;
}

// POST /devices/register
// Idempotent: if device_id already exists, returns the existing record.
router.post('/register', async (req: Request, res: Response) => {
  const { device_id, user_id, public_key } = req.body as {
    device_id?: string;
    user_id?: string;
    public_key?: string;
  };

  if (!device_id || !user_id || !public_key) {
    res.status(400).json({ error: 'device_id, user_id, and public_key are required' });
    return;
  }

  // Upsert: update public_key if device already exists (handles keypair regeneration)
  await query<DeviceRow>(
    `INSERT INTO devices (device_id, user_id, public_key, nonce, chain_nonce)
     VALUES ($1, $2, $3, 0, 0)
     ON CONFLICT (device_id) DO UPDATE SET public_key = EXCLUDED.public_key, nonce = 0`,
    [device_id, user_id, public_key]
  );

  const result = await query<DeviceRow>(
    `SELECT device_id, user_id, public_key, nonce, chain_nonce
     FROM devices
     WHERE device_id = $1`,
    [device_id]
  );

  res.status(200).json(result.rows[0]);
});

export default router;
