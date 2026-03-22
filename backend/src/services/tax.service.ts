const LRS_THRESHOLD = 700_000;

export type TCSPurpose = "education_loan" | "education" | "medical" | string;

export interface TCSResult {
  type: "TCS";
  rate: number;
  amount: number;
}

export interface ComputeTCSParams {
  pan: string;
  yearly_remittance: number;
  amount: number;
  purpose: TCSPurpose;
}

function getRate(purpose: TCSPurpose): number {
  if (purpose === "education_loan") return 0.005;
  if (purpose === "education" || purpose === "medical") return 0.05;
  return 0.2;
}

export class TaxEngine {
  computeTCS({ pan, yearly_remittance, amount, purpose }: ComputeTCSParams): TCSResult {
    // Below or at threshold — no TCS
    if (yearly_remittance + amount <= LRS_THRESHOLD) {
      return { type: "TCS", rate: 0, amount: 0 };
    }

    const rate = getRate(purpose);

    // Already above threshold — full amount is taxable
    let taxable: number;
    if (yearly_remittance >= LRS_THRESHOLD) {
      taxable = amount;
    } else {
      // Partially crosses threshold — only the excess portion is taxable
      taxable = amount - (LRS_THRESHOLD - yearly_remittance);
    }

    return { type: "TCS", rate, amount: taxable * rate };
  }
}

export const taxEngine = new TaxEngine();
