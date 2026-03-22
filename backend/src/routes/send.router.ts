import { Router, Request, Response } from 'express';
import { query } from '../db/client';
import { cryptoService } from '../services/crypto.service';
import { riskEngine } from '../services/risk.service';
import { ledgerService } from '../services/ledger.service';

const router = Router();

const CHAIN_ID = process.env.CHAIN_ID ?? 'starknet-mainnet';
const TIMESTAMP_TOLERANCE_MS = 5 * 60 * 1000; // ±5 minutes

interface SendRequestBody {
  tx_id: string;
  sender_id: string;
  receiver_id: string;
  amount: number;
  device_id: string;
  nonce: number;
  timestamp: number;
  chain_id: string;
  tx_commitment: string;
  signature: string;
}

interface DeviceRow {
  device_id: string;
  user_id: string;
  public_key: string;
  nonce: string; // pg returns bigint as string
}

interface TxCommitmentRow {
  tx_id: string;
}

// POST /send
// Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 18.2
router.post('/', async (req: Request, res: Response) => {
  const {
    tx_id,
    sender_id,
    receiver_id,
    amount,
    device_id,
    nonce,
    timestamp,
    chain_id,
    tx_commitment,
    signature,
  } = req.body as SendRequestBody;

  // Basic presence check
  if (
    !tx_id || !sender_id || !receiver_id || amount == null ||
    !device_id || nonce == null || timestamp == null ||
    !chain_id || !tx_commitment || !signature
  ) {
    res.status(400).json({ error: 'Missing required fields' });
    return;
  }

  // Step 2: Validate device ownership — fetch device first so we have the public key
  // (Req 7.1 needs the public key; Req 18.2 needs device-level nonce)
  const deviceResult = await query<DeviceRow>(
    `SELECT device_id, user_id, public_key, nonce FROM devices WHERE device_id = $1`,
    [device_id]
  );

  const device = deviceResult.rows[0];

  if (!device || device.user_id !== sender_id) {
    // Device not found or doesn't belong to sender → treat as auth failure
    res.status(401).json({ error: 'Device not found or does not belong to sender' });
    return;
  }

  // Step 1: Verify signature (Req 7.1, 7.2)
  const isValid = cryptoService.verifySignature(tx_commitment, signature, device.public_key);
  if (!isValid) {
    res.status(401).json({ error: 'Signature verification failed' });
    return;
  }

  // Step 3: Validate nonce — device.nonce must equal request nonce (Req 7.3, 7.4, 18.2)
  const expectedNonce = parseInt(device.nonce, 10);
  if (nonce !== expectedNonce) {
    res.status(409).json({ error: 'Nonce mismatch', expected: expectedNonce, received: nonce });
    return;
  }

  // Step 4: Validate timestamp ±5 minutes (Req 7.x)
  const now = Date.now();
  if (Math.abs(now - timestamp) > TIMESTAMP_TOLERANCE_MS) {
    res.status(400).json({ error: 'Timestamp out of acceptable range (±5 minutes)' });
    return;
  }

  // Step 5: Validate chain_id (Req 7.x)
  if (chain_id !== CHAIN_ID) {
    res.status(400).json({ error: `Invalid chain_id. Expected: ${CHAIN_ID}` });
    return;
  }

  // Step 6: Idempotency check on tx_commitment (Req 7.x)
  const existingTx = await query<TxCommitmentRow>(
    `SELECT tx_id FROM ledger_transactions WHERE tx_commitment = $1`,
    [tx_commitment]
  );

  if (existingTx.rows.length > 0) {
    res.status(409).json({ error: 'Duplicate transaction commitment', tx_id: existingTx.rows[0].tx_id });
    return;
  }

  // Step 7: Risk check (Req 7.5, 7.6)
  const riskDecision = await riskEngine.evaluate(device_id, amount);
  if (riskDecision === 'hold') {
    res.status(422).json({ error: 'Transaction held by risk engine' });
    return;
  }

  // Step 8: Create ledger transaction (Req 7.7)
  await ledgerService.createTransaction({
    tx_id,
    sender_id,
    receiver_id,
    amount,
    device_id,
    nonce,
    signature,
    tx_commitment,
  });

  // Auto-commit immediately (recovery job handles edge cases but mobile needs instant status)
  await ledgerService.commitTransaction(tx_id);

  // Step 9: Increment device nonce (Req 7.8, 18.2)
  await query(
    `UPDATE devices SET nonce = nonce + 1 WHERE device_id = $1`,
    [device_id]
  );

  // Step 10: Return 200 with tx_id (Req 7.8)
  res.status(200).json({ tx_id });
});

export default router;
