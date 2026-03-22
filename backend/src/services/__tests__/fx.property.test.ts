/**
 * Property-based tests for FXService breakdown arithmetic.
 *
 * Property 12: total_payable always equals amount + platform_fee + fx_fee + tax.amount
 * Property 13: platform_fee is always exactly 1% of amount; fx_fee is always exactly 0.7% of amount
 *
 * **Validates: Requirements 5.2, 5.3, 5.5**
 */

import * as fc from 'fast-check';
import { FXService, BreakdownParams } from '../fx.service';
import { TCSPurpose } from '../tax.service';

const fxService = new FXService();

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

/** Positive integer amounts from ₹1 to ₹1,00,00,000 (10 million) */
const amountArb = fc.integer({ min: 1, max: 10_000_000 });

/** Yearly remittance from 0 to ₹35,00,000 (covers below/above LRS threshold) */
const yearlyRemittanceArb = fc.integer({ min: 0, max: 3_500_000 });

/** Representative set of purposes covering all TCS rate bands */
const purposeArb: fc.Arbitrary<TCSPurpose> = fc.oneof(
  fc.constant('education_loan' as TCSPurpose),
  fc.constant('education' as TCSPurpose),
  fc.constant('medical' as TCSPurpose),
  fc.constant('other' as TCSPurpose),
  fc.constant('travel' as TCSPurpose),
);

/** Simplified PAN (10-char string) */
const panArb = fc.string({ minLength: 10, maxLength: 10 });

/** Full BreakdownParams arbitrary */
const breakdownParamsArb: fc.Arbitrary<BreakdownParams> = fc.record({
  amount: amountArb,
  yearly_remittance: yearlyRemittanceArb,
  purpose: purposeArb,
  pan: panArb,
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('FXService — breakdown arithmetic properties', () => {
  /**
   * Property 12: total_payable always equals amount + platform_fee + fx_fee + tax.amount
   *
   * **Validates: Requirements 5.5**
   */
  it('Property 12: total_payable === amount + platform_fee + fx_fee + tax.amount', () => {
    fc.assert(
      fc.property(breakdownParamsArb, (params) => {
        const breakdown = fxService.computeBreakdown(params);

        const expected = breakdown.amount_inr + breakdown.platform_fee + breakdown.fx_fee + breakdown.tax.amount;

        expect(breakdown.total_payable).toBeCloseTo(expected, 10);
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Property 13a: platform_fee is always exactly 1% of amount
   *
   * **Validates: Requirements 5.2**
   */
  it('Property 13a: platform_fee === amount * 0.01', () => {
    fc.assert(
      fc.property(breakdownParamsArb, (params) => {
        const breakdown = fxService.computeBreakdown(params);

        expect(breakdown.platform_fee).toBeCloseTo(params.amount * 0.01, 10);
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Property 13b: fx_fee is always exactly 0.7% of amount
   *
   * **Validates: Requirements 5.3**
   */
  it('Property 13b: fx_fee === amount * 0.007', () => {
    fc.assert(
      fc.property(breakdownParamsArb, (params) => {
        const breakdown = fxService.computeBreakdown(params);

        expect(breakdown.fx_fee).toBeCloseTo(params.amount * 0.007, 10);
      }),
      { numRuns: 100 }
    );
  });
});
