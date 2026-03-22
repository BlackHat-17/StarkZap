/**
 * ProofService — generates Merkle inclusion proofs for anchored transactions.
 *
 * For a given tx_id:
 *   1. Look up tx_commitment and batch_id from ledger_transactions
 *   2. If batch_id is null → transaction not yet anchored → { anchored: false }
 *   3. Fetch all transactions in the same batch (ordered by created_at ASC)
 *   4. Rebuild the Merkle tree and extract the sibling path for our tx
 *   5. Return { anchored: true, tx_commitment, batch_id, proof, root }
 *
 * Requirements: 15.1, 15.2, 15.3
 */

import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';
import { query } from '../db/client';
import { buildMerkleRoot } from '../jobs/merkle.job';

/** 64 hex zeros — same padding used by the Merkle engine */
const ZERO_HASH = '0'.repeat(64);

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ProofResult =
  | { anchored: false }
  | {
      anchored: true;
      tx_commitment: string;
      batch_id: number;
      proof: string[];
      root: string;
    };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function nextPowerOf2(n: number): number {
  if (n <= 1) return 1;
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

/**
 * Build a Merkle inclusion proof for the leaf at `index` in `leaves`.
 *
 * Pads leaves to the next power of 2 with ZERO_HASH, then collects the
 * sibling hash at each level from leaf to root.
 *
 * Returns an array of sibling hashes (bottom-up).
 */
function buildMerkleProof(leaves: string[], index: number): string[] {
  const size = nextPowerOf2(leaves.length);
  let layer: string[] = [
    ...leaves,
    ...Array(size - leaves.length).fill(ZERO_HASH),
  ];

  const proof: string[] = [];
  let idx = index;

  while (layer.length > 1) {
    // Sibling index: XOR with 1 flips between even/odd
    const siblingIdx = idx ^ 1;
    proof.push(layer[siblingIdx]);

    // Move up one level
    const next: string[] = [];
    for (let i = 0; i < layer.length; i += 2) {
      const left = layer[i];
      const right = layer[i + 1];
      const combined = new Uint8Array(32 + 32);
      combined.set(hexToBytes(left), 0);
      combined.set(hexToBytes(right), 32);
      next.push(bytesToHex(sha256(combined)));
    }
    layer = next;
    idx = Math.floor(idx / 2);
  }

  return proof;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Return a Merkle inclusion proof for the given transaction.
 *
 * Requirements: 15.1, 15.2, 15.3
 */
export async function getProof(tx_id: string): Promise<ProofResult> {
  // 1. Look up the transaction
  const txResult = await query<{ tx_commitment: string; batch_id: string | null }>(
    `SELECT tx_commitment, batch_id
       FROM ledger_transactions
      WHERE tx_id = $1`,
    [tx_id]
  );

  if (txResult.rows.length === 0) {
    return { anchored: false };
  }

  const { tx_commitment, batch_id } = txResult.rows[0];

  // 2. Not yet anchored
  if (batch_id === null) {
    return { anchored: false };
  }

  const batchIdNum = Number(batch_id);

  // 3. Fetch all transactions in the same batch, ordered by created_at ASC
  const batchResult = await query<{ tx_commitment: string }>(
    `SELECT tx_commitment
       FROM ledger_transactions
      WHERE batch_id = $1
      ORDER BY created_at ASC`,
    [batchIdNum]
  );

  const batchTxs = batchResult.rows;

  // 4. Compute leaves: SHA256(tx_commitment) for each tx
  const leaves: string[] = batchTxs.map((tx) =>
    bytesToHex(sha256(tx.tx_commitment))
  );

  // 5. Find the index of our tx in the leaves array
  const ourLeaf = bytesToHex(sha256(tx_commitment));
  const leafIndex = leaves.indexOf(ourLeaf);

  // 6. Build the Merkle proof (sibling hashes from leaf to root)
  const proof = buildMerkleProof(leaves, leafIndex);

  // 7. Get the root from merkle_batches
  const rootResult = await query<{ merkle_root: string }>(
    `SELECT merkle_root
       FROM merkle_batches
      WHERE batch_id = $1`,
    [batchIdNum]
  );

  const root = rootResult.rows[0]?.merkle_root ?? buildMerkleRoot(leaves);

  return {
    anchored: true,
    tx_commitment,
    batch_id: batchIdNum,
    proof,
    root,
  };
}
