/**
 * Property-based tests for MerkleEngine — buildMerkleRoot
 *
 * Validates: Requirements 12.2, 12.3
 */

import * as fc from 'fast-check';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';
import { buildMerkleRoot } from '../merkle.job';

// ---------------------------------------------------------------------------
// Helpers (mirrors the implementation)
// ---------------------------------------------------------------------------

const ZERO_HASH = '0'.repeat(64);

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/** SHA256(left_bytes || right_bytes) as hex */
function hashPair(left: string, right: string): string {
  const leftBytes = hexToBytes(left);
  const rightBytes = hexToBytes(right);
  const combined = new Uint8Array(leftBytes.length + rightBytes.length);
  combined.set(leftBytes, 0);
  combined.set(rightBytes, leftBytes.length);
  return bytesToHex(sha256(combined));
}

// ---------------------------------------------------------------------------
// Arbitrary: a valid 64-char lowercase hex string (simulates a SHA256 leaf)
// ---------------------------------------------------------------------------

const hexLeaf = fc
  .uint8Array({ minLength: 32, maxLength: 32 })
  .map((bytes) => bytesToHex(bytes));

// ---------------------------------------------------------------------------
// Property 14: single-leaf Merkle root equals the leaf itself
//
// nextPowerOf2(1) === 1, so no padding occurs and the while-loop
// (current.length > 1) never executes — the root IS the leaf.
//
// Validates: Requirements 12.2
// ---------------------------------------------------------------------------

/**
 * **Validates: Requirements 12.2**
 */
describe('Property 14 — single-leaf Merkle root', () => {
  it('buildMerkleRoot([leaf]) === leaf (single-node tree has root equal to the leaf)', () => {
    fc.assert(
      fc.property(hexLeaf, (leaf) => {
        const actual = buildMerkleRoot([leaf]);
        return actual === leaf;
      }),
      { numRuns: 100 }
    );
  });
});

// ---------------------------------------------------------------------------
// Property 15: adding a distinct leaf to a batch changes the Merkle root
//
// Generate a non-empty list of leaves, then append one extra leaf that is
// guaranteed to differ from all existing leaves. The two roots must differ.
//
// Validates: Requirements 12.3
// ---------------------------------------------------------------------------

/**
 * **Validates: Requirements 12.3**
 */
describe('Property 15 — adding a transaction changes the Merkle root', () => {
  it('buildMerkleRoot(leaves) !== buildMerkleRoot([...leaves, extraLeaf]) when extraLeaf is distinct', () => {
    fc.assert(
      fc.property(
        // At least 1 leaf in the base set
        fc.array(hexLeaf, { minLength: 1, maxLength: 8 }),
        // An extra leaf that is different from all base leaves
        hexLeaf,
        (baseLeaves, candidate) => {
          // Ensure the extra leaf is not already in the base set
          // (collision probability is negligible but we guard explicitly)
          fc.pre(!baseLeaves.includes(candidate));

          const rootBefore = buildMerkleRoot(baseLeaves);
          const rootAfter = buildMerkleRoot([...baseLeaves, candidate]);

          return rootBefore !== rootAfter;
        }
      ),
      { numRuns: 100 }
    );
  });
});
