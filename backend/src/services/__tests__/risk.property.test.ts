/**
 * Property-based tests for RiskEngine thresholds.
 *
 * Property 5: Any amount strictly above RISK_MAX_AMOUNT always returns "hold"
 * Property 6: Any amount at or below RISK_MAX_AMOUNT with velocity=0 always returns "allow"
 *
 * Validates: Requirements 11.3, 11.4, 11.5
 */

import * as fc from 'fast-check';
import { RiskEngine } from '../risk.service';

// ---------------------------------------------------------------------------
// Mock the db/client module
// ---------------------------------------------------------------------------
jest.mock('../../db/client', () => ({
  query: jest.fn(),
}));

import { query } from '../../db/client';

const mockQuery = query as jest.MockedFunction<typeof query>;

// ---------------------------------------------------------------------------
// Setup: use a known RISK_MAX_AMOUNT so generators can be precise
// ---------------------------------------------------------------------------
const RISK_MAX_AMOUNT = 100_000;

beforeAll(() => {
  process.env.RISK_MAX_AMOUNT = String(RISK_MAX_AMOUNT);
  // Set velocity threshold high so it never triggers in Property 6 tests
  process.env.RISK_MAX_VELOCITY = '1000';
});

afterAll(() => {
  delete process.env.RISK_MAX_AMOUNT;
  delete process.env.RISK_MAX_VELOCITY;
});

beforeEach(() => {
  jest.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

/** Amounts strictly above RISK_MAX_AMOUNT */
const aboveMaxArb = fc.integer({ min: RISK_MAX_AMOUNT + 1, max: RISK_MAX_AMOUNT * 10 });

/** Amounts at or below RISK_MAX_AMOUNT (including 0 and the boundary) */
const atOrBelowMaxArb = fc.integer({ min: 0, max: RISK_MAX_AMOUNT });

/** Any non-empty device_id string */
const deviceIdArb = fc.string({ minLength: 1, maxLength: 64 });

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('RiskEngine — threshold properties', () => {
  /**
   * Property 5: Any amount strictly above RISK_MAX_AMOUNT always returns "hold"
   *
   * Validates: Requirements 11.4
   */
  it('Property 5: amount > RISK_MAX_AMOUNT always returns "hold"', async () => {
    await fc.assert(
      fc.asyncProperty(deviceIdArb, aboveMaxArb, async (device_id, amount) => {
        // Velocity doesn't matter here — amount check fires first
        mockQuery.mockResolvedValue({ rows: [{ count: '0' }], rowCount: 1 } as any);

        const engine = new RiskEngine();
        const result = await engine.evaluate(device_id, amount);

        expect(result).toBe('hold');
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Property 6: Any amount at or below RISK_MAX_AMOUNT with velocity=0 always returns "allow"
   *
   * Validates: Requirements 11.3, 11.5
   */
  it('Property 6: amount <= RISK_MAX_AMOUNT with velocity=0 always returns "allow"', async () => {
    await fc.assert(
      fc.asyncProperty(deviceIdArb, atOrBelowMaxArb, async (device_id, amount) => {
        // Mock velocity count of 0
        mockQuery.mockResolvedValue({ rows: [{ count: '0' }], rowCount: 1 } as any);

        const engine = new RiskEngine();
        const result = await engine.evaluate(device_id, amount);

        expect(result).toBe('allow');
      }),
      { numRuns: 100 }
    );
  });
});
