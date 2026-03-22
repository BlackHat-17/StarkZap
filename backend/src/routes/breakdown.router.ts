import { Router, Request, Response } from 'express';
import { fxService } from '../services/fx.service';
import { TCSPurpose } from '../services/tax.service';

const router = Router();

router.get('/', (req: Request, res: Response) => {
  const { amount, country, pan, yearly_remittance, purpose } = req.query;

  const parsedAmount = Number(amount);
  const parsedYearlyRemittance = Number(yearly_remittance);

  if (!amount || isNaN(parsedAmount)) {
    return res.status(400).json({ error: 'Invalid or missing amount' });
  }

  if (!yearly_remittance || isNaN(parsedYearlyRemittance)) {
    return res.status(400).json({ error: 'Invalid or missing yearly_remittance' });
  }

  const breakdown = fxService.computeBreakdown({
    amount: parsedAmount,
    yearly_remittance: parsedYearlyRemittance,
    purpose: (purpose as TCSPurpose) ?? 'other',
    pan: (pan as string) ?? '',
  });

  return res.json(breakdown);
});

export default router;
