import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

import authRouter from './routes/auth.router';
import devicesRouter from './routes/devices.router';
import sendRouter from './routes/send.router';
import balanceRouter from './routes/balance.router';
import breakdownRouter from './routes/breakdown.router';
import proofRouter from './routes/proof.router';
import transactionsRouter from './routes/transactions.router';

const app = express();

// ---------------------------------------------------------------------------
// Environment validation
// ---------------------------------------------------------------------------
if (!process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET is not set');
}
const JWT_SECRET = process.env.JWT_SECRET;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
type JwtPayload = {
  userId: string;
  deviceId: string;
};

// Extend Express Request globally (temporary inline version)
declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload;
    }
  }
}

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------
app.use(express.json());

// JWT auth middleware
function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or invalid Authorization header' });
    return;
  }

  const [, token] = authHeader.split(' ');

  try {
    const payload = jwt.verify(token, JWT_SECRET) as JwtPayload;

    if (!payload.userId || !payload.deviceId) {
      throw new Error('Invalid token payload');
    }

    req.user = payload;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------
app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/auth', authRouter);

// Device registration can be public (first-time setup)
app.use('/devices', devicesRouter);

// Protected routes
app.use('/send', requireAuth, sendRouter);
app.use('/balance', requireAuth, balanceRouter);
app.use('/breakdown', requireAuth, breakdownRouter);
app.use('/proof', requireAuth, proofRouter);
app.use('/transactions', requireAuth, transactionsRouter);

// ---------------------------------------------------------------------------
// Global Error Handler
// ---------------------------------------------------------------------------
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[Global Error]', err);
  res.status(500).json({ error: 'Internal Server Error' });
});

export default app;