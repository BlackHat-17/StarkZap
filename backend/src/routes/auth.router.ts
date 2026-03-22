import { Router, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { query } from '../db/client';

const router = Router();

// In-memory OTP store: phone -> otp
const otpStore = new Map<string, string>();

const MOCK_OTP = '123456';
const JWT_SECRET = process.env.JWT_SECRET ?? 'dev-secret';
const JWT_EXPIRY = '24h';

// POST /auth/request-otp
router.post('/request-otp', (req: Request, res: Response) => {
  const { phone } = req.body as { phone?: string };

  if (!phone) {
    res.status(400).json({ error: 'phone is required' });
    return;
  }

  otpStore.set(phone, MOCK_OTP);
  res.json({ message: 'OTP sent' });
});

// POST /auth/verify-otp
router.post('/verify-otp', async (req: Request, res: Response) => {
  const { phone, otp, device_id } = req.body as { phone?: string; otp?: string; device_id?: string };

  if (!phone || !otp) {
    res.status(400).json({ error: 'phone and otp are required' });
    return;
  }

  const storedOtp = otpStore.get(phone);
  if (!storedOtp || storedOtp !== otp) {
    res.status(401).json({ error: 'Invalid or expired OTP' });
    return;
  }

  otpStore.delete(phone);

  // Look up existing user or create one
  let userRow = await query<{ user_id: string }>(
    `SELECT user_id FROM users WHERE phone = $1`, [phone]
  );

  let userId: string;
  if (userRow.rows.length > 0) {
    userId = userRow.rows[0].user_id;
  } else {
    userId = uuidv4();
    await query(
      `INSERT INTO users (user_id, phone) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [userId, phone]
    );
  }

  const deviceId = device_id ?? 'mobile-device-001';
  const token = jwt.sign({ userId, deviceId, phone }, JWT_SECRET, { expiresIn: JWT_EXPIRY });
  res.json({ token, user_id: userId });
});

export default router;
