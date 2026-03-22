/**
 * Property-based tests for TaxEngine TCS threshold boundary and rate selection.
 *
 * Property 8: When yearly_remittance + amount <= 700000, tax.amount is always 0
 * Property 9: When yearly_remittance >= 700000, tax.amount equals amount × rate for the given purpose
 * Property 10: TCS is only applied to the portion of amount exceeding the LRS threshold
 * Property 11: Purpose "education_loan" always yields rate 0.5%; "education"/"medical" always yield 5%; all other purposes always yield 20%
 *
 * Validates: Requirements 6.2, 6.3, 6.4, 6.5, 6.6, 6.7
 */

import * as fc from 'fast-check';
import { TaxEngine, TCSPurpose } from '../tax.service';

const LRS_THRESHOLD = 700_000;

const engine = new TaxEngine();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getExpectedRate(purpose: TCSPurpose): number {
  if (purpose === 'education_loan') return 0.005;
  if (purpose === 'education' || purpose === 'medical') return 0.05;
  return 0.2;
}

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

/** Valid PAN string (simplified) */
const panArb = fc.string({ minLength: 10, maxLength: 10 });

/** Purpose values covering all three rate bands */
const purposeArb = fc.oneof(
  fc.constant('education_loan' as TCSPurpose),
  fc.constant('education' as TCSPurpose),
  fc.constant('medical' as TCSPurpose),
  fc.constant('other' as TCSPurpose),
  fc.constant('travel' as TCSPurpose),
);

/**
 * Generates (yearly_remittance, amount) pairs where their sum <= LRS_THRESHOLD.
 * Both values are non-negative integers.
 */
const belowThresholdArb = fc
  .integer({ min: 0, max: LRS_THRESHOLD })
  .chain((yearly_remittance) =>
    fc
      .integer({ min: 0, max: LRS_THRESHOLD - yearly_remittance })
      .map((amount) => ({ yearly_remittance, amount }))
  );

/**
 * Generates yearly_remittance >= LRS_THRESHOLD and a positive amount.
 */
const alreadyAboveThresholdArb = fc.record({
  yearly_remittance: fc.integer({ min: LRS_THRESHOLD, max: LRS_THRESHOLD * 5 }),
  amount: fc.integer({ min: 1, max: LRS_THRESHOLD }),
});

/**
 * Generates yearly_remittance < LRS_THRESHOLD and amount such that
 * yearly_remittance + amount > LRS_THRESHOLD (partial crossing).
 */
const partialCrossArb = fc
  .integer({ min: 0, max: LRS_THRESHOLD - 1 })
  .chain((yearly_remittance) =>
    fc
      .integer({ min: LRS_THRESHOLD - yearly_remittance + 1, max: LRS_THRESHOLD * 2 })
      .map((amount) => ({ yearly_remittance, amount }))
  );

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('TaxEngine — TCS threshold boundary properties', () => {
  /**
   * Property 8: When yearly_remittance + amount <= 700000, tax.amount is always 0
   *
   * Validates: Requirements 6.2
   */
  it('Property 8: yearly_remittance + amount <= 700000 → tax.amount === 0', () => {
    fc.assert(
      fc.property(panArb, belowThresholdArb, purposeArb, (pan, { yearly_remittance, amount }, purpose) => {
        const result = engine.computeTCS({ pan, yearly_remittance, amount, purpose });

        expect(result.type).toBe('TCS');
        expect(result.amount).toBe(0);
        expect(result.rate).toBe(0);
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Property 9: When yearly_remittance >= 700000, tax.amount equals amount × rate
   *
   * Validates: Requirements 6.3
   */
  it('Property 9: yearly_remittance >= 700000 → tax.amount === amount × rate', () => {
    fc.assert(
      fc.property(panArb, alreadyAboveThresholdArb, purposeArb, (pan, { yearly_remittance, amount }, purpose) => {
        const result = engine.computeTCS({ pan, yearly_remittance, amount, purpose });
        const expectedRate = getExpectedRate(purpose);

        expect(result.type).toBe('TCS');
        expect(result.rate).toBe(expectedRate);
        expect(result.amount).toBeCloseTo(amount * expectedRate, 10);
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Property 10: TCS is only applied to the portion of amount exceeding the LRS threshold
   * (yearly_remittance < 700000, yearly_remittance + amount > 700000)
   *
   * Validates: Requirements 6.4
   */
  it('Property 10: partial threshold crossing → tax.amount === (amount - (700000 - yearly_remittance)) × rate', () => {
    fc.assert(
      fc.property(panArb, partialCrossArb, purposeArb, (pan, { yearly_remittance, amount }, purpose) => {
        const result = engine.computeTCS({ pan, yearly_remittance, amount, purpose });
        const expectedRate = getExpectedRate(purpose);
        const taxablePortion = amount - (LRS_THRESHOLD - yearly_remittance);

        expect(result.type).toBe('TCS');
        expect(result.rate).toBe(expectedRate);
        expect(result.amount).toBeCloseTo(taxablePortion * expectedRate, 10);
      }),
      { numRuns: 100 }
    );
  });
});

// ---------------------------------------------------------------------------
// Property 11 — TCS rate selection
// ---------------------------------------------------------------------------

/**
 * Arbitrary for yearly_remittance already at or above the LRS threshold,
 * paired with a positive amount. This ensures TCS always applies so we can
 * test the rate in isolation.
 */
const aboveThresholdForRateArb = fc.record({
  yearly_remittance: fc.integer({ min: LRS_THRESHOLD, max: LRS_THRESHOLD * 5 }),
  amount: fc.integer({ min: 1, max: LRS_THRESHOLD }),
});

/**
 * Generates purpose strings that are NOT one of the three special values.
 * Filters out the exact strings "education_loan", "education", and "medical".
 */
const otherPurposeArb = fc
  .string({ minLength: 1, maxLength: 30 })
  .filter((s) => s !== 'education_loan' && s !== 'education' && s !== 'medical');

describe('TaxEngine — TCS rate selection (Property 11)', () => {
  /**
   * Property 11a: purpose "education_loan" always yields rate 0.5%
   *
   * **Validates: Requirements 6.5**
   */
  it('Property 11a: purpose "education_loan" → rate === 0.005', () => {
    fc.assert(
      fc.property(panArb, aboveThresholdForRateArb, (pan, { yearly_remittance, amount }) => {
        const result = engine.computeTCS({ pan, yearly_remittance, amount, purpose: 'education_loan' });

        expect(result.rate).toBe(0.005);
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Property 11b: purpose "education" always yields rate 5%
   *
   * **Validates: Requirements 6.6**
   */
  it('Property 11b: purpose "education" → rate === 0.05', () => {
    fc.assert(
      fc.property(panArb, aboveThresholdForRateArb, (pan, { yearly_remittance, amount }) => {
        const result = engine.computeTCS({ pan, yearly_remittance, amount, purpose: 'education' });

        expect(result.rate).toBe(0.05);
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Property 11c: purpose "medical" always yields rate 5%
   *
   * **Validates: Requirements 6.6**
   */
  it('Property 11c: purpose "medical" → rate === 0.05', () => {
    fc.assert(
      fc.property(panArb, aboveThresholdForRateArb, (pan, { yearly_remittance, amount }) => {
        const result = engine.computeTCS({ pan, yearly_remittance, amount, purpose: 'medical' });

        expect(result.rate).toBe(0.05);
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Property 11d: any purpose other than "education_loan", "education", or "medical" always yields rate 20%
   *
   * **Validates: Requirements 6.7**
   */
  it('Property 11d: arbitrary non-special purpose → rate === 0.2', () => {
    fc.assert(
      fc.property(panArb, aboveThresholdForRateArb, otherPurposeArb, (pan, { yearly_remittance, amount }, purpose) => {
        const result = engine.computeTCS({ pan, yearly_remittance, amount, purpose });

        expect(result.rate).toBe(0.2);
      }),
      { numRuns: 100 }
    );
  });
});
