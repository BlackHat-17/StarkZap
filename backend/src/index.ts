import 'dotenv/config';
import app from './app';
import { startRecoveryJob } from './jobs/recovery.job';
import { startMerkleJob } from './jobs/merkle.job';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set');
}

if (!process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET is not set');
}

const PORT = process.env.PORT ?? 3000;

const RECOVERY_INTERVAL_MS = parseInt(process.env.RECOVERY_INTERVAL_MS || '30000', 10);
const MERKLE_INTERVAL_MS = parseInt(process.env.MERKLE_INTERVAL_MS || '60000', 10);

app.listen(PORT, () => {
  console.log(`GlobePay backend listening on port ${PORT}`);
  startRecoveryJob(RECOVERY_INTERVAL_MS);
  startMerkleJob(MERKLE_INTERVAL_MS);
});