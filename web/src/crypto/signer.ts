import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';
import { secp256k1 } from '@noble/curves/secp256k1';
import { hexToBytes } from '@noble/curves/abstract/utils';

export interface CommitmentFields {
  tx_id: string; sender_id: string; receiver_id: string;
  amount: number | string; nonce: number | string;
  device_id: string; timestamp: number | string; chain_id: string;
}

export function computeCommitment(fields: CommitmentFields): string {
  const raw = [
    fields.tx_id, fields.sender_id, fields.receiver_id,
    String(fields.amount), String(fields.nonce), fields.device_id,
    String(fields.timestamp), fields.chain_id,
  ].join('');
  return bytesToHex(sha256(new TextEncoder().encode(raw)));
}

export function signCommitment(commitment: string, privateKey: string): string {
  const sig = secp256k1.sign(hexToBytes(commitment), hexToBytes(privateKey));
  return bytesToHex(sig.toCompactRawBytes());
}
