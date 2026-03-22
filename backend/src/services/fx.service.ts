import { taxEngine, TCSResult, TCSPurpose } from "./tax.service";

const FX_RATE = 83;

export interface BreakdownParams {
  amount: number;
  yearly_remittance: number;
  purpose: TCSPurpose;
  pan: string;
}

export interface Breakdown {
  amount_inr: number;
  usd_amount: number;
  fx_rate: number;
  platform_fee: number;
  fx_fee: number;
  tax: TCSResult;
  total_payable: number;
}

export class FXService {
  computeBreakdown({ amount, yearly_remittance, purpose, pan }: BreakdownParams): Breakdown {
    const usd_amount = amount / FX_RATE;
    const platform_fee = amount * 0.01;
    const fx_fee = amount * 0.007;
    const tax = taxEngine.computeTCS({ pan, yearly_remittance, amount, purpose });
    const total_payable = amount + platform_fee + fx_fee + tax.amount;

    return {
      amount_inr: amount,
      usd_amount,
      fx_rate: FX_RATE,
      platform_fee,
      fx_fee,
      tax,
      total_payable,
    };
  }
}

export const fxService = new FXService();
