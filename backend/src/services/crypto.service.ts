import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils';
import { secp256k1 } from '@noble/curves/secp256k1';

export interface CommitmentFields {
  tx_id: string;
  sender_id: string;
  receiver_id: string;
  amount: string | number;
  nonce: string | number;
  device_id: string;
  timestamp: string | number;
  chain_id: string | number;
}

/**
 * CryptoService — TX_Commitment computation and ECDSA signature verification.
 *
 * Requirements: 3.1, 3.2, 3.3, 7.1
 */
export class CryptoService {
  /**
   * Computes the TX_Commitment as SHA-256 of the concatenated UTF-8 fields:
   * tx_id || sender_id || receiver_id || amount || nonce || device_id || timestamp || chain_id
   *
   * Returns a lowercase hex string.
   */
  computeCommitment(fields: CommitmentFields): string {
    const { tx_id, sender_id, receiver_id, amount, nonce, device_id, timestamp, chain_id } = fields;

    const concatenated =
      String(tx_id) +
      String(sender_id) +
      String(receiver_id) +
      String(amount) +
      String(nonce) +
      String(device_id) +
      String(timestamp) +
      String(chain_id);

    const hash = sha256(new TextEncoder().encode(concatenated));
    return bytesToHex(hash);
  }

  /**
   * Verifies an ECDSA secp256k1 signature.
   *
   * @param commitment - hex string of the TX_Commitment (32-byte message hash)
   * @param signature  - compact (64-byte) hex-encoded signature
   * @param publicKey  - uncompressed or compressed hex-encoded public key
   * @returns true if the signature is valid, false otherwise
   */
  verifySignature(commitment: string, signature: string, publicKey: string): boolean {
    try {
      const sigBytes = hexToBytes(signature);
      const msgBytes = hexToBytes(commitment);
      const pubKeyBytes = hexToBytes(publicKey);
      return secp256k1.verify(sigBytes, msgBytes, pubKeyBytes);
    } catch {
      return false;
    }
  }
}

export const cryptoService = new CryptoService();
