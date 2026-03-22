/**
 * Property test for nonce monotonicity — POST /send
 *
 * Property 7: After a successful POST /send, the device nonce is exactly previous_nonce + 1
 * Validates: Requirements 3.4, 7.8, 18.1, 18.2
 */

import * as fc from 'fast-check';
import jwt from 'jsonwebtoken';
import request from 'supertest';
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

// Arbitrary: nonce values from 0 to 1,000,000
const nonceArb = fc.integer({ min: 0, max: 1_000_000 });

// Arbitrary: valid send payload fields (strings are non-empty, amount is positive)
const sendPayloadArb = fc.record({
  tx_id: fc.uuid(),
  sender_id: fc.uuid(),
  receiver_id: fc.uuid(),
  amount: fc.integer({ min: 1, max: 100_000 }),
  device_id: fc.string({ minLength: 1, maxLength: 64 }).filter((s) => s.trim().length > 0),
  tx_commitment: fc.hexaString({ minLength: 64, maxLength: 64 }),
  signature: fc.hexaString({ minLength: 64, maxLength: 64 }),
});

describe('Property 7: Nonce monotonicity — POST /send', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it(
    'nonce increment is always exactly +1 (uses nonce = nonce + 1, not a specific value)',
    async () => {
      await fc.assert(
        fc.asyncProperty(nonceArb, sendPayloadArb, async (startingNonce, payloadFields) => {
          jest.clearAllMocks();

          const payload = {
            ...payloadFields,
            nonce: startingNonce,
            timestamp: Date.now(),
            chain_id: 'starknet-mainnet',
          };

          const mockDevice = {
            device_id: payload.device_id,
            user_id: payload.sender_id,
            public_key: 'aabbcc',
            nonce: String(startingNonce),
          };

          // Mock sequence:
          // 1. Device lookup → returns device with startingNonce
          // 2. Idempotency check → no duplicate
          // 3. Nonce UPDATE → success
          mockQuery
            .mockResolvedValueOnce({ rows: [mockDevice], rowCount: 1 } as any)
            .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)
            .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any);

          mockVerifySignature.mockReturnValue(true);
          mockEvaluate.mockResolvedValue('allow');
          mockCreateTransaction.mockResolvedValue(undefined);

          const res = await request(app).post('/send').set('Authorization', `Bearer ${TEST_TOKEN}`).send(payload);

          // The request must succeed
          expect(res.status).toBe(200);
          expect(res.body).toHaveProperty('tx_id', payload.tx_id);

          // Find the UPDATE query that increments the nonce
          const nonceUpdateCall = mockQuery.mock.calls.find(
            (call) =>
              typeof call[0] === 'string' &&
              call[0].includes('nonce = nonce + 1')
          );

          // Property 7: The UPDATE must use the relative increment `nonce = nonce + 1`
          // (not a hardcoded value like `nonce = 5`), ensuring monotonicity regardless
          // of the starting nonce value.
          expect(nonceUpdateCall).toBeDefined();

          const updateSql = nonceUpdateCall![0] as string;
          // Must contain the relative increment expression
          expect(updateSql).toMatch(/nonce\s*=\s*nonce\s*\+\s*1/);
          // Must NOT contain a hardcoded nonce value (e.g., `nonce = 42`)
          expect(updateSql).not.toMatch(/nonce\s*=\s*\d+/);

          // The UPDATE must be scoped to the correct device_id
          expect(nonceUpdateCall![1]).toEqual([payload.device_id]);
        }),
        { numRuns: 50 }
      );
    }
  );
});
