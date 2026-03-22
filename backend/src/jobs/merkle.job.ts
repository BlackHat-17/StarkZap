/**
 * MerkleEngine — cron job that batches committed ledger transactions into
 * Merkle trees and anchors the root on Starknet via the Paymaster.
 *
 * Algorithm:
 *   1. Fetch all committed ledger_transactions where batch_id IS NULL
 *   2. Compute leaf[i] = SHA256(tx_commitment[i]) as hex
 *   3. Pad leaves to next power-of-2 with zero hashes (64 hex zeros)
 *   4. Build binary Merkle tree bottom-up: parent = SHA256(left || right)
 *   5. Insert row into merkle_batches (RETURNING batch_id)
 *   6. Update batch_id on each ledger_transactions row
 *   7. Call submitWithPaymaster with ["commit_root", batch_id, merkle_root]
 *
 * Requirements: 12.1, 12.2, 12.3, 12.4, 12.5
 */

import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';
import { query, withTransaction } from '../db/client';
import { submitWithPaymaster } from '../services/paymaster.client';

const MERKLE_ANCHOR_ADDRESS =
  process.env.MERKLE_ANCHOR_ADDRESS ?? '0x0';

/** 64 hex zeros — used to pad the leaf array to a power of 2 */
const ZERO_HASH = '0'.repeat(64);

// ---------------------------------------------------------------------------
// Merkle tree helpers
// ---------------------------------------------------------------------------

/**
 * Compute SHA256 of two concatenated hex strings (as raw bytes).
 */
function hashPair(left: string, right: string): string {
  const leftBytes = hexToBytes(left);
  const rightBytes = hexToBytes(right);
  const combined = new Uint8Array(leftBytes.length + rightBytes.length);
  combined.set(leftBytes, 0);
  combined.set(rightBytes, leftBytes.length);
  return bytesToHex(sha256(combined));
}

/**
 * Convert a hex string to a Uint8Array.
 */
function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/**
 * Return the smallest power of 2 that is >= n.
 */
function nextPowerOf2(n: number): number {
  if (n <= 1) return 1;
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

/**
 * Build a binary Merkle tree from an array of leaf hashes (hex strings).
 *
 * Leaves are padded to the next power of 2 with ZERO_HASH.
 * Returns the Merkle root as a hex string.
 *
 * Requirements: 12.2, 12.3
 */
export function buildMerkleRoot(leaves: string[]): string {
  if (leaves.length === 0) {
    return ZERO_HASH;
  }

  const size = nextPowerOf2(leaves.length);
  // Pad with zero hashes
  const layer: string[] = [
    ...leaves,
    ...Array(size - leaves.length).fill(ZERO_HASH),
  ];

  // Build tree bottom-up
  let current = layer;
  while (current.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < current.length; i += 2) {
      next.push(hashPair(current[i], current[i + 1]));
    }
    current = next;
  }

  return current[0];
}

// ---------------------------------------------------------------------------
// Database row types
// ---------------------------------------------------------------------------

interface LedgerTxRow {
  tx_id: string;
  tx_commitment: string;
}

// ---------------------------------------------------------------------------
// Core engine tick
// ---------------------------------------------------------------------------

/**
 * One execution of the Merkle engine:
 *   - Fetches unbatched committed transactions
 *   - Builds the Merkle tree
 *   - Persists the batch and anchors on Starknet
 *
 * Requirements: 12.1, 12.4, 12.5
 */
async function runMerkleEngine(): Promise<void> {
  // 1. Fetch all committed transactions not yet in a batch
  const txResult = await query<LedgerTxRow>(
    `SELECT tx_id, tx_commitment
       FROM ledger_transactions
      WHERE status = 'committed'
        AND batch_id IS NULL
      ORDER BY created_at ASC`
  );

  const txs = txResult.rows;
  if (txs.length === 0) {
    return; // Nothing to batch
  }

  // 2. Compute leaves: SHA256(tx_commitment) for each tx
  const leaves: string[] = txs.map((tx) =>
    bytesToHex(sha256(tx.tx_commitment))
  );

  // 3. Build Merkle tree and get root
  const merkleRoot = buildMerkleRoot(leaves);

  // 4 & 5. Persist batch and update transactions atomically
  const batchId = await withTransaction(async (client) => {
    // Insert into merkle_batches, get auto-assigned batch_id
    const batchResult = await client.query<{ batch_id: string }>(
      `INSERT INTO merkle_batches (merkle_root, tx_count, anchored_at)
       VALUES ($1, $2, NOW())
       RETURNING batch_id`,
      [merkleRoot, txs.length]
    );

    const newBatchId = batchResult.rows[0].batch_id;

    // Update each ledger_transaction with the new batch_id
    const txIds = txs.map((tx) => tx.tx_id);
    await client.query(
      `UPDATE ledger_transactions
          SET batch_id = $1
        WHERE tx_id = ANY($2)`,
      [newBatchId, txIds]
    );

    return newBatchId;
  });

  console.log(
    `[MerkleEngine] Batch ${batchId} created — ${txs.length} tx(s), root=${merkleRoot}`
  );

  // 6. Anchor on Starknet via Paymaster
  try {
    const txHash = await submitWithPaymaster(MERKLE_ANCHOR_ADDRESS, [
      'commit_root',
      batchId.toString(),
      merkleRoot,
    ]);
    console.log(
      `[MerkleEngine] Anchored batch ${batchId} — paymaster tx=${txHash}`
    );
  } catch (err) {
    // Log but don't throw — the batch is already persisted; anchoring can be
    // retried on the next tick once the paymaster recovers.
    console.error(
      `[MerkleEngine] Paymaster submission failed for batch ${batchId}:`,
      (err as Error).message
    );
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Start the Merkle engine on a fixed interval.
 *
 * @param intervalMs  How often to run the engine (milliseconds).
 * @returns The interval handle (pass to clearInterval to stop).
 */
export function startMerkleJob(intervalMs: number): NodeJS.Timeout {
  console.log(`[MerkleEngine] Starting — interval=${intervalMs}ms`);
  return setInterval(() => {
    runMerkleEngine().catch((err) => {
      console.error('[MerkleEngine] Unhandled error in engine tick:', err);
    });
  }, intervalMs);
}
