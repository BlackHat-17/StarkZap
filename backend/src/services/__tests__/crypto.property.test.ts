/**
 * Property-based tests for CryptoService commitment determinism and signature round-trip.
 *
 * Property 3: computeCommitment is pure — same inputs always produce the same SHA-256 output.
 * Property 4: A signature produced by signing a commitment with a private key always verifies
 *             against the corresponding public key.
 *
 * Validates: Requirements 3.1, 3.2, 7.1
 */

import * as fc from 'fast-check';
import { secp256k1 } from '@noble/curves/secp256k1';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils';
import { CryptoService, CommitmentFields } from '../crypto.service';

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

const commitmentFieldsArb: fc.Arbitrary<CommitmentFields> = fc.record({
  tx_id: fc.string({ minLength: 1, maxLength: 64 }),
  sender_id: fc.string({ minLength: 1, maxLength: 64 }),
  receiver_id: fc.string({ minLength: 1, maxLength: 64 }),
  amount: fc.oneof(
    fc.integer({ min: 1, max: 10_000_000 }).map((n) => n / 100),
    fc.integer({ min: 1, max: 10_000_000 }).map(String)
  ),
  nonce: fc.oneof(
    fc.nat({ max: 1_000_000 }),
    fc.nat({ max: 1_000_000 }).map(String)
  ),
  device_id: fc.string({ minLength: 1, maxLength: 64 }),
  timestamp: fc.oneof(
    fc.integer({ min: 0, max: 9_999_999_999 }),
    fc.integer({ min: 0, max: 9_999_999_999 }).map(String)
  ),
  chain_id: fc.oneof(
    fc.integer({ min: 1, max: 9999 }),
    fc.integer({ min: 1, max: 9999 }).map(String)
  ),
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('CryptoService — commitment determinism (Property 3)', () => {
  const service = new CryptoService();

  /**
   * Property 3: computeCommitment is pure — same inputs always produce the same SHA-256 output.
   *
   * Validates: Requirements 3.1
   */
  it('Property 3: computeCommitment returns the same hex string for the same inputs on repeated calls', () => {
    fc.assert(
      fc.property(commitmentFieldsArb, (fields) => {
        const first = service.computeCommitment(fields);
        const second = service.computeCommitment(fields);

        // Same inputs → same output (pure function)
        expect(first).toBe(second);

        // Output must be a valid 64-character lowercase hex string (SHA-256 = 32 bytes)
        expect(first).toMatch(/^[0-9a-f]{64}$/);
      }),
      { numRuns: 100 }
    );
  });
});

describe('CryptoService — signature round-trip (Property 4)', () => {
  const service = new CryptoService();

  /**
   * Property 4: A signature produced by signing a commitment with a private key always verifies
   * against the corresponding public key.
   *
   * **Validates: Requirements 3.2, 7.1**
   */
  it('Property 4: sign(commitment, privateKey) always verifies against the corresponding public key', () => {
    // Arbitrary secp256k1 private key: 32 random bytes in valid scalar range
    const privateKeyArb = fc.uint8Array({ minLength: 32, maxLength: 32 }).filter((bytes) => {
      // Must be non-zero and less than the curve order
      const isNonZero = bytes.some((b) => b !== 0);
      // secp256k1 order n = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141
      // A simple upper-bound check: first byte must be <= 0xFF (always true) and not all 0xFF
      const notAllFF = bytes.some((b) => b !== 0xff);
      return isNonZero && notAllFF;
    });

    fc.assert(
      fc.property(commitmentFieldsArb, privateKeyArb, (fields, privateKey) => {
        // 1. Compute the commitment
        const commitment = service.computeCommitment(fields);

        // 2. Sign the commitment using the private key
        const sig = secp256k1.sign(hexToBytes(commitment), privateKey);
        const signatureHex = sig.toCompactHex();

        // 3. Derive the public key (compressed)
        const publicKeyHex = bytesToHex(secp256k1.getPublicKey(privateKey));

        // 4. Verify the signature via CryptoService
        const valid = service.verifySignature(commitment, signatureHex, publicKeyHex);

        expect(valid).toBe(true);
      }),
      { numRuns: 50 }
    );
  });
});
