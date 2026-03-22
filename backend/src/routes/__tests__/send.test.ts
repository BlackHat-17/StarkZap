import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../../app';
import * as dbClient from '../../db/client';
import { cryptoService } from '../../services/crypto.service';
import { riskEngine } from '../../services/risk.service';
import { ledgerService } from '../../services/ledger.service';

const TEST_TOKEN = jwt.sign({ user_id: 'test-user', phone: '+910000000000' }, 'dev-secret');

jest.mock('../../db/client');
jest.mock('../../services/crypto.service');
jest.mock('../../services/risk.service');
jest.mock('../../services/ledger.service');

const mockQuery = dbClient.query as jest.MockedFunction<typeof dbClient.query>;
const mockVerifySignature = cryptoService.verifySignature as jest.MockedFunction<
  typeof cryptoService.verifySignature
>;
const mockEvaluate = riskEngine.evaluate as jest.MockedFunction<typeof riskEngine.evaluate>;
const mockCreateTransaction = ledgerService.createTransaction as jest.MockedFunction<
  typeof ledgerService.createTransaction
>;

const DEVICE_ID = 'device-test-001';
const SENDER_ID = '550e8400-e29b-41d4-a716-446655440001';
const RECEIVER_ID = '550e8400-e29b-41d4-a716-446655440002';
const PUBLIC_KEY = '04abcdef1234567890abcdef1234567890';

const basePayload = {
  tx_id: 'tx-test-001',
  sender_id: SENDER_ID,
  receiver_id: RECEIVER_ID,
  amount: 1000,
  device_id: DEVICE_ID,
  nonce: 0,
  timestamp: Date.now(),
  chain_id: 'starknet-mainnet',
  tx_commitment: 'abc123commitment',
  signature: 'deadsig',
};

const mockDevice = {
  device_id: DEVICE_ID,
  user_id: SENDER_ID,
  public_key: PUBLIC_KEY,
  nonce: '0',
};

describe('POST /send', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // Test case 1: Bad signature → 401
  it('returns 401 when signature verification fails', async () => {
    // Device lookup succeeds
    mockQuery.mockResolvedValueOnce({ rows: [mockDevice], rowCount: 1 } as any);
    // Signature is invalid
    mockVerifySignature.mockReturnValue(false);

    const res = await request(app).post('/send').set('Authorization', `Bearer ${TEST_TOKEN}`).send(basePayload);

    expect(res.status).toBe(401);
    expect(res.body).toHaveProperty('error');
  });

  // Test case 2: Device not found → 401
  it('returns 401 when device is not found', async () => {
    // Device lookup returns empty rows
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any);

    const res = await request(app).post('/send').set('Authorization', `Bearer ${TEST_TOKEN}`).send(basePayload);

    expect(res.status).toBe(401);
    expect(res.body).toHaveProperty('error');
    // verifySignature should never be called if device not found
    expect(mockVerifySignature).not.toHaveBeenCalled();
  });

  // Test case 3: Nonce mismatch → 409
  it('returns 409 when nonce does not match expected device nonce', async () => {
    // Device has nonce=5, request sends nonce=3
    mockQuery.mockResolvedValueOnce({
      rows: [{ ...mockDevice, nonce: '5' }],
      rowCount: 1,
    } as any);
    mockVerifySignature.mockReturnValue(true);

    const res = await request(app)
      .post('/send')
      .set('Authorization', `Bearer ${TEST_TOKEN}`)
      .send({ ...basePayload, nonce: 3 });

    expect(res.status).toBe(409);
    expect(res.body).toHaveProperty('error');
    expect(res.body.expected).toBe(5);
    expect(res.body.received).toBe(3);
  });

  // Test case 4: Risk hold → 422
  it('returns 422 when risk engine returns "hold"', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [mockDevice], rowCount: 1 } as any) // device lookup
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any); // idempotency check
    mockVerifySignature.mockReturnValue(true);
    mockEvaluate.mockResolvedValue('hold');

    const res = await request(app).post('/send').set('Authorization', `Bearer ${TEST_TOKEN}`).send(basePayload);

    expect(res.status).toBe(422);
    expect(res.body).toHaveProperty('error');
    expect(mockCreateTransaction).not.toHaveBeenCalled();
  });

  // Test case 5: Happy path → 200 with tx_id, nonce increment called
  it('returns 200 with tx_id and increments device nonce on success', async () => {
    const txId = 'tx-happy-001';
    const payload = {
      ...basePayload,
      tx_id: txId,
      nonce: 0,
      timestamp: Date.now(),
    };

    mockQuery
      .mockResolvedValueOnce({ rows: [mockDevice], rowCount: 1 } as any) // device lookup (nonce=0)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)            // idempotency check
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any);           // nonce increment UPDATE

    mockVerifySignature.mockReturnValue(true);
    mockEvaluate.mockResolvedValue('allow');
    mockCreateTransaction.mockResolvedValue(undefined);

    const res = await request(app).post('/send').set('Authorization', `Bearer ${TEST_TOKEN}`).send(payload);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ tx_id: txId });

    // Verify nonce increment query was called
    const nonceIncrementCall = mockQuery.mock.calls.find(
      (call) => typeof call[0] === 'string' && call[0].includes('nonce = nonce + 1')
    );
    expect(nonceIncrementCall).toBeDefined();
    expect(nonceIncrementCall![1]).toEqual([DEVICE_ID]);

    // Verify ledger transaction was created
    expect(mockCreateTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        tx_id: txId,
        sender_id: SENDER_ID,
        receiver_id: RECEIVER_ID,
        amount: 1000,
        nonce: 0,
      })
    );
  });
});
