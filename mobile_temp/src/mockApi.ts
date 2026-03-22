/**
 * mockApi.ts — intercepts all fetch() calls in-process so the app runs
 * without a real backend. OTP is always "123456".
 *
 * Wire this up BEFORE AppRegistry.registerComponent in index.js:
 *   import './src/mockApi';
 */

import { v4 as uuidv4 } from 'uuid';

// ── In-memory state ──────────────────────────────────────────────────────────

interface User {
  user_id: string;
  phone: string;
  balance: number;
}

interface Device {
  device_id: string;
  user_id: string;
  public_key: string;
  nonce: number;
}

interface Tx {
  tx_id: string;
  sender_id: string;
  receiver_id: string;
  amount: number;
  tx_commitment: string;
  status: 'pending' | 'committed';
}

const users: Map<string, User> = new Map();
const devices: Map<string, Device> = new Map();
const txs: Map<string, Tx> = new Map();
const commitments: Set<string> = new Set();

// Seed two users so the demo works out of the box
const ALICE_ID = 'alice-user-id-0001';
const BOB_ID   = 'bob-user-id-0002';
users.set('+911111111111', { user_id: ALICE_ID, phone: '+911111111111', balance: 5000 });
users.set('+912222222222', { user_id: BOB_ID,   phone: '+912222222222', balance: 0 });

// ── JWT helpers (no real crypto — just base64 for demo) ──────────────────────

function makeJwt(userId: string, phone: string): string {
  const header  = btoa(JSON.stringify({ alg: 'none', typ: 'JWT' }));
  const payload = btoa(JSON.stringify({ user_id: userId, phone, exp: Date.now() + 3600_000 }));
  return `${header}.${payload}.mock-sig`;
}

// ── Route handlers ───────────────────────────────────────────────────────────

function handleHealth(): Response {
  return json({ status: 'ok' });
}

function handleRequestOtp(body: Record<string, string>): Response {
  const { phone } = body;
  if (!phone) return json({ error: 'phone required' }, 400);
  // Auto-create user if not seen before
  if (!users.has(phone)) {
    users.set(phone, { user_id: uuidv4(), phone, balance: 0 });
  }
  console.log(`[mockApi] OTP for ${phone} is 123456`);
  return json({ message: 'OTP sent' });
}

function handleVerifyOtp(body: Record<string, string>): Response {
  const { phone, otp } = body;
  if (otp !== '123456') return json({ error: 'Invalid OTP' }, 401);
  const user = users.get(phone);
  if (!user) return json({ error: 'User not found' }, 404);
  return json({ token: makeJwt(user.user_id, phone) });
}

function handleRegisterDevice(body: Record<string, string>): Response {
  const { device_id, user_id, public_key } = body;
  if (!device_id || !user_id || !public_key) return json({ error: 'Missing fields' }, 400);
  devices.set(device_id, { device_id, user_id, public_key, nonce: 0 });
  return json({ device_id });
}

function handleBalance(userId: string): Response {
  // Find user by user_id
  for (const u of users.values()) {
    if (u.user_id === userId) {
      return json({ user_id: userId, balance_inr: u.balance });
    }
  }
  return json({ error: 'User not found' }, 404);
}

function handleBreakdown(searchParams: URLSearchParams): Response {
  const amount = parseFloat(searchParams.get('amount') ?? '0');
  if (!amount || amount <= 0) return json({ error: 'Invalid amount' }, 400);
  const fxRate = 83.5;
  const platformFee = parseFloat((amount * 0.005).toFixed(2));
  const fxFee       = parseFloat((amount * 0.003).toFixed(2));
  const taxAmount   = parseFloat(((platformFee + fxFee) * 0.18).toFixed(2));
  const totalPayable = parseFloat((amount + platformFee + fxFee + taxAmount).toFixed(2));
  return json({
    amount_inr: amount,
    usd_amount: parseFloat((amount / fxRate).toFixed(4)),
    fx_rate: fxRate,
    platform_fee: platformFee,
    fx_fee: fxFee,
    tax: { type: 'GST', rate: 0.18, amount: taxAmount },
    total_payable: totalPayable,
  });
}

function handleSend(body: Record<string, unknown>, authUserId: string | null): Response {
  const { tx_id, sender_id, receiver_id, amount, device_id, nonce, tx_commitment } = body as {
    tx_id: string; sender_id: string; receiver_id: string;
    amount: number; device_id: string; nonce: number; tx_commitment: string;
  };

  if (!tx_id || !sender_id || !receiver_id || amount == null || !device_id || nonce == null || !tx_commitment) {
    return json({ error: 'Missing fields' }, 400);
  }

  // Auth check
  if (authUserId && authUserId !== sender_id) {
    return json({ error: 'Unauthorized' }, 401);
  }

  // Idempotency
  if (commitments.has(tx_commitment)) {
    return json({ error: 'Duplicate commitment' }, 409);
  }

  // Nonce check
  const device = devices.get(device_id);
  if (device && device.nonce !== nonce) {
    return json({ error: 'Nonce mismatch', expected: device.nonce, received: nonce }, 409);
  }

  // Balance check
  let sender: User | undefined;
  for (const u of users.values()) {
    if (u.user_id === sender_id) { sender = u; break; }
  }
  if (!sender || sender.balance < amount) {
    return json({ error: 'Insufficient balance' }, 422);
  }

  // Execute transfer
  let receiver: User | undefined;
  for (const u of users.values()) {
    if (u.user_id === receiver_id) { receiver = u; break; }
  }
  if (!receiver) return json({ error: 'Receiver not found' }, 404);

  sender.balance   -= amount;
  receiver.balance += amount;
  if (device) device.nonce += 1;
  commitments.add(tx_commitment);
  txs.set(tx_id, { tx_id, sender_id, receiver_id, amount, tx_commitment, status: 'committed' });

  return json({ tx_id });
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function extractBearer(headers: HeadersInit | undefined): string | null {
  if (!headers) return null;
  const auth = (headers as Record<string, string>)['Authorization'] ?? '';
  if (!auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7);
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    return payload.user_id ?? null;
  } catch {
    return null;
  }
}

// ── Fetch interceptor ────────────────────────────────────────────────────────

const _realFetch = global.fetch;

global.fetch = async function mockFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;

  // Only intercept calls to our backend
  if (!url.includes('localhost') && !url.includes('10.') && !url.includes('192.168')) {
    return _realFetch(input, init);
  }

  const method = (init?.method ?? 'GET').toUpperCase();
  const authUserId = extractBearer(init?.headers as HeadersInit | undefined);

  let body: Record<string, unknown> = {};
  if (init?.body && typeof init.body === 'string') {
    try { body = JSON.parse(init.body); } catch { /* ignore */ }
  }

  // Parse path + query
  let pathname = url;
  let searchParams = new URLSearchParams();
  try {
    const parsed = new URL(url);
    pathname = parsed.pathname;
    searchParams = parsed.searchParams;
  } catch {
    const qIdx = url.indexOf('?');
    if (qIdx !== -1) {
      pathname = url.slice(0, qIdx);
      searchParams = new URLSearchParams(url.slice(qIdx + 1));
    }
  }

  console.log(`[mockApi] ${method} ${pathname}`);

  // Route dispatch
  if (pathname === '/health') return handleHealth();
  if (pathname === '/auth/request-otp' && method === 'POST') return handleRequestOtp(body as Record<string, string>);
  if (pathname === '/auth/verify-otp'  && method === 'POST') return handleVerifyOtp(body as Record<string, string>);
  if (pathname === '/devices/register' && method === 'POST') return handleRegisterDevice(body as Record<string, string>);
  if (pathname === '/breakdown'        && method === 'GET')  return handleBreakdown(searchParams);
  if (pathname === '/send'             && method === 'POST') return handleSend(body, authUserId);

  // /balance/:userId
  const balMatch = pathname.match(/^\/balance\/(.+)$/);
  if (balMatch && method === 'GET') return handleBalance(balMatch[1]);

  return json({ error: `No mock route for ${method} ${pathname}` }, 404);
};
