/**
 * Signer — TX_Commitment computation and ECDSA signing for GlobePay mobile.
 *
 * Mirrors the backend CryptoService so both sides produce identical commitments.
 *
 * Requirements: 3.1, 3.2, 3.3, 3.5
 */

import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';
import { secp256k1 } from '@noble/curves/secp256k1';
import { hexToBytes } from '@noble/curves/abstract/utils';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CommitmentFields {
  tx_id: string;
  sender_id: string;
  receiver_id: string;
  amount: number | string;
  nonce: number | string;
  device_id: string;
  timestamp: number | string;
  chain_id: string;
}

// ---------------------------------------------------------------------------
// Commitment
// ---------------------------------------------------------------------------

/**
 * Compute SHA-256 of the concatenated commitment fields.
 * Must match the backend `CryptoService.computeCommitment` exactly.
 *
 * Requirements: 3.1
 */
export function computeCommitment(fields: CommitmentFields): string {
  const raw = [
    fields.tx_id,
    fields.sender_id,
    fields.receiver_id,
    String(fields.amount),
    String(fields.nonce),
    fields.device_id,
    String(fields.timestamp),
    fields.chain_id,
  ].join('');

  // TextEncoder is not available in Hermes — encode manually
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i) & 0xff;
  return bytesToHex(sha256(bytes));
}

// ---------------------------------------------------------------------------
// Signing
// ---------------------------------------------------------------------------

/**
 * Sign a commitment hex string with the given secp256k1 private key.
 * Returns the DER-encoded signature as a hex string.
 *
 * Requirements: 3.2
 */
export function signCommitment(commitment: string, privateKey: string): string {
  const msgBytes = hexToBytes(commitment);
  const privBytes = hexToBytes(privateKey);
  const sig = secp256k1.sign(msgBytes, privBytes);
  // Use compact 64-byte format — matches backend verifySignature expectation
  return bytesToHex(sig.toCompactRawBytes());
}

// ---------------------------------------------------------------------------
// Biometric / PIN gate
// ---------------------------------------------------------------------------

/**
 * Prompt the user for biometric authentication or PIN before signing.
 *
 * In production, replace with `react-native-biometrics` or Expo LocalAuthentication.
 * This stub resolves immediately (simulates success) for development.
 *
 * Requirements: 3.5
 */
export async function requireBiometricOrPIN(): Promise<void> {
  // TODO: integrate react-native-biometrics
  // Example:
  //   const { available } = await ReactNativeBiometrics.isSensorAvailable();
  //   if (available) {
  //     const { success } = await ReactNativeBiometrics.simplePrompt({ promptMessage: 'Confirm payment' });
  //     if (!success) throw new Error('Biometric authentication failed');
  //   }
  return Promise.resolve();
}
