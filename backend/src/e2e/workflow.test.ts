/**
 * End-to-end workflow test — Login → Device Register → Send Payment → Verify Balances
 *
 * Runs against a live backend (requires DATABASE_URL or local Postgres).
 * Seeds two users (Alice and Bob), transfers ₹1000 from Alice to Bob,
 * then asserts balances are correct.
 *
 * Run with:
 *   PAYMASTER_MODE=mock JWT_SECRET=dev-secret npx ts-node src/e2e/workflow.test.ts
 */

import 'dotenv/config';
import { secp256k1 } from '@noble/curves/secp256k1';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';
import { v4 as uuidv4 } from 'uuid';
import * as jwt from 'jsonwebtoken';
import { query, withTransaction } from '../db/client';

const BASE = 'http://localhost:3000';
const JWT_SECRET = process.env.JWT_SECRET ?? 'dev-secret';
const CHAIN_ID = 'starknet-mainnet';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeToken(userId: string, phone: string): string {
  // Must match requireAuth middleware: expects userId and deviceId fields
  return jwt.sign({ userId, phone, deviceId: 'e2e-test' }, JWT_SECRET, { expiresIn: '1h' });
}

function computeCommitment(fields: {
  tx_id: string; sender_id: string; receiver_id: string;
  amount: number; nonce: number; device_id: string;
  timestamp: number; chain_id: string;
}): string {
  const raw = [
    fields.tx_id, fields.sender_id, fields.receiver_id,
    String(fields.amount), String(fields.nonce), fields.device_id,
    String(fields.timestamp), fields.chain_id,
  ].join('');
  return bytesToHex(sha256(new TextEncoder().encode(raw)));
}

function signCommitment(commitment: string, privateKeyHex: string): string {
  const msgBytes = hexToBytes(commitment);
  const privBytes = hexToBytes(privateKeyHex);
  const sig = secp256k1.sign(msgBytes, privBytes);
  return bytesToHex(sig.toCompactRawBytes());
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

async function apiGet(path: string, token: string) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return { status: res.status, body: await res.json() };
}

async function apiPost(path: string, body: object, token?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`  ✗ FAIL: ${message}`);
    process.exit(1);
  }
  console.log(`  ✓ ${message}`);
}

// ---------------------------------------------------------------------------
// Seed helpers — insert directly into DB to bypass OTP flow
// ---------------------------------------------------------------------------

async function seedUser(phone: string): Promise<string> {
  const userId = uuidv4();
  await query(
    `INSERT INTO users (user_id, phone) VALUES ($1, $2) ON CONFLICT (phone) DO NOTHING`,
    [userId, phone]
  );
  // Return the actual user_id (may differ if phone already existed)
  const result = await query<{ user_id: string }>(
    `SELECT user_id FROM users WHERE phone = $1`, [phone]
  );
  return result.rows[0].user_id;
}

async function seedBalance(userId: string, amount: number): Promise<void> {
  // Insert a committed transaction crediting the user (from a "system" sender)
  const txId = uuidv4();
  const systemId = '00000000-0000-0000-0000-000000000000';
  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO ledger_transactions
         (tx_id, sender_id, receiver_id, amount, status, tx_commitment, created_at)
       VALUES ($1, $2, $3, $4, 'committed', $5, NOW())`,
      [txId, systemId, userId, amount, `seed-${txId}`]
    );
    // Debit the system account, credit the user being seeded
    await client.query(
      `INSERT INTO ledger_entries (entry_id, tx_id, user_id, type, amount, device_id, nonce, signature)
       VALUES ($1, $2, $3, 'debit',  $4, 'system', 0, 'seed'),
              ($5, $2, $6, 'credit', $4, 'system', 0, 'seed')`,
      [uuidv4(), txId, systemId, amount, uuidv4(), userId]
    );
  });
}

// ---------------------------------------------------------------------------
// Main workflow
// ---------------------------------------------------------------------------

async function run() {
  console.log('\n═══════════════════════════════════════════');
  console.log('  GlobePay E2E Workflow Test');
  console.log('═══════════════════════════════════════════\n');

  // ── Step 1: Health check ──────────────────────────────────────────────────
  console.log('Step 1: Health check');
  const health = await fetch(`${BASE}/health`);
  assert(health.status === 200, 'Backend is reachable');

  // ── Step 2: Seed users ────────────────────────────────────────────────────
  console.log('\nStep 2: Seed users (Alice + Bob)');
  const aliceId = await seedUser('+911111111111');
  const bobId   = await seedUser('+912222222222');
  console.log(`  Alice user_id: ${aliceId}`);
  console.log(`  Bob   user_id: ${bobId}`);
  assert(!!aliceId && !!bobId, 'Users seeded');

  // ── Step 3: Seed Alice's balance ──────────────────────────────────────────
  console.log('\nStep 3: Seed Alice with ₹5000 opening balance');
  await seedBalance(aliceId, 5000);

  // ── Step 4: Auth — get JWT tokens ─────────────────────────────────────────
  console.log('\nStep 4: Auth — request + verify OTP');
  const aliceOtpReq = await apiPost('/auth/request-otp', { phone: '+911111111111' });
  assert(aliceOtpReq.status === 200, 'Alice OTP requested');

  const aliceVerify = await apiPost('/auth/verify-otp', { phone: '+911111111111', otp: '123456' });
  assert(aliceVerify.status === 200, 'Alice OTP verified');
  assert(!!aliceVerify.body.token, 'Alice received JWT');

  // Use a token with the seeded user_id so balance queries work
  const aliceToken = makeToken(aliceId, '+911111111111');
  const bobToken   = makeToken(bobId,   '+912222222222');

  // ── Step 5: Register Alice's device ───────────────────────────────────────
  console.log('\nStep 5: Register Alice\'s device');
  const alicePrivKey = bytesToHex(secp256k1.utils.randomPrivateKey());
  const alicePubKey  = bytesToHex(secp256k1.getPublicKey(hexToBytes(alicePrivKey), false));
  const aliceDeviceId = `device-alice-${Date.now()}`;

  const devReg = await apiPost('/devices/register', {
    device_id: aliceDeviceId,
    user_id: aliceId,
    public_key: alicePubKey,
  });
  assert(devReg.status === 200, 'Alice device registered');
  assert(devReg.body.device_id === aliceDeviceId, 'Device ID matches');

  // ── Step 6: Check Alice's balance before payment ──────────────────────────
  console.log('\nStep 6: Check balances before payment');
  const aliceBalBefore = await apiGet(`/balance/${aliceId}`, aliceToken);
  const bobBalBefore   = await apiGet(`/balance/${bobId}`,   bobToken);
  assert(aliceBalBefore.status === 200, 'Alice balance fetched');
  assert(bobBalBefore.status === 200,   'Bob balance fetched');
  console.log(`  Alice balance: ₹${aliceBalBefore.body.balance_inr}`);
  console.log(`  Bob   balance: ₹${bobBalBefore.body.balance_inr}`);

  // ── Step 7: Get breakdown for ₹1000 ──────────────────────────────────────
  console.log('\nStep 7: Fetch breakdown for ₹1000');
  const breakdown = await apiGet(
    '/breakdown?amount=1000&country=US&pan=AAAAA0000A&yearly_remittance=0&purpose=other',
    aliceToken
  );
  assert(breakdown.status === 200, 'Breakdown fetched');
  assert(breakdown.body.amount_inr === 1000, 'Amount is ₹1000');
  assert(breakdown.body.total_payable > 1000, 'Total payable includes fees');
  console.log(`  Platform fee: ₹${breakdown.body.platform_fee}`);
  console.log(`  FX fee:       ₹${breakdown.body.fx_fee}`);
  console.log(`  Total:        ₹${breakdown.body.total_payable}`);

  // ── Step 8: Send ₹1000 from Alice to Bob ──────────────────────────────────
  console.log('\nStep 8: Send ₹1000 from Alice → Bob');
  const txId     = uuidv4();
  const nonce    = 0;
  const timestamp = Date.now();
  const amount   = 1000;

  const commitment = computeCommitment({
    tx_id: txId, sender_id: aliceId, receiver_id: bobId,
    amount, nonce, device_id: aliceDeviceId, timestamp, chain_id: CHAIN_ID,
  });
  const signature = signCommitment(commitment, alicePrivKey);

  const sendResult = await apiPost('/send', {
    tx_id: txId,
    sender_id: aliceId,
    receiver_id: bobId,
    amount,
    device_id: aliceDeviceId,
    nonce,
    timestamp,
    chain_id: CHAIN_ID,
    tx_commitment: commitment,
    signature,
  }, aliceToken);

  assert(sendResult.status === 200, 'Payment accepted (HTTP 200)');
  assert(sendResult.body.tx_id === txId, 'Returned tx_id matches');
  console.log(`  tx_id: ${sendResult.body.tx_id}`);

  // ── Step 9: Verify nonce incremented ─────────────────────────────────────
  console.log('\nStep 9: Verify device nonce incremented');
  const deviceRow = await query<{ nonce: string }>(
    `SELECT nonce FROM devices WHERE device_id = $1`, [aliceDeviceId]
  );
  assert(deviceRow.rows[0].nonce === '1', 'Device nonce is now 1');

  // ── Step 10: Verify ledger entries ────────────────────────────────────────
  console.log('\nStep 10: Verify ledger entries');
  const entries = await query<{ user_id: string; type: string; amount: string }>(
    `SELECT le.user_id, le.type, le.amount
       FROM ledger_entries le
       JOIN ledger_transactions lt ON lt.tx_id = le.tx_id
      WHERE lt.tx_id = $1`, [txId]
  );
  const debit  = entries.rows.find(e => e.type === 'debit');
  const credit = entries.rows.find(e => e.type === 'credit');
  assert(!!debit,  'Debit entry exists');
  assert(!!credit, 'Credit entry exists');
  assert(debit!.user_id === aliceId, 'Debit is from Alice');
  assert(credit!.user_id === bobId,  'Credit is to Bob');
  assert(Number(debit!.amount) === amount,  'Debit amount is ₹1000');
  assert(Number(credit!.amount) === amount, 'Credit amount is ₹1000');

  // ── Step 11: Commit the transaction (simulate recovery job) ───────────────
  console.log('\nStep 11: Commit transaction');
  await query(
    `UPDATE ledger_transactions SET status = 'committed' WHERE tx_id = $1`, [txId]
  );

  // ── Step 12: Check balances after payment ─────────────────────────────────
  console.log('\nStep 12: Check balances after payment');
  const aliceBalAfter = await apiGet(`/balance/${aliceId}`, aliceToken);
  const bobBalAfter   = await apiGet(`/balance/${bobId}`,   bobToken);
  console.log(`  Alice balance: ₹${aliceBalAfter.body.balance_inr}`);
  console.log(`  Bob   balance: ₹${bobBalAfter.body.balance_inr}`);

  const aliceDiff = Number(aliceBalAfter.body.balance_inr) - Number(aliceBalBefore.body.balance_inr);
  const bobDiff   = Number(bobBalAfter.body.balance_inr)   - Number(bobBalBefore.body.balance_inr);
  assert(aliceDiff === -1000, `Alice balance decreased by ₹1000 (diff: ${aliceDiff})`);
  assert(bobDiff   ===  1000, `Bob balance increased by ₹1000 (diff: ${bobDiff})`);

  // ── Step 13: Idempotency — replay same tx should return 409 ───────────────
  console.log('\nStep 13: Replay same transaction (idempotency check)');
  const replay = await apiPost('/send', {
    tx_id: txId, sender_id: aliceId, receiver_id: bobId,
    amount, device_id: aliceDeviceId, nonce: 1, timestamp: Date.now(),
    chain_id: CHAIN_ID, tx_commitment: commitment, signature,
  }, aliceToken);
  assert(replay.status === 409, 'Duplicate commitment rejected with 409');

  // ── Done ──────────────────────────────────────────────────────────────────
  console.log('\n═══════════════════════════════════════════');
  console.log('  All checks passed ✓');
  console.log('═══════════════════════════════════════════\n');
  process.exit(0);
}

run().catch((err) => {
  console.error('\n✗ Unexpected error:', err.message);
  process.exit(1);
});
