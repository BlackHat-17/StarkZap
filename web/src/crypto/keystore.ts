import { secp256k1 } from '@noble/curves/secp256k1';
import { bytesToHex } from '@noble/curves/abstract/utils';

export interface Keypair { publicKey: string; privateKey: string; }

const storageKey = (deviceId: string) => `globepay:keypair:${deviceId}`;

export function getOrCreateKeypair(deviceId: string): Keypair {
  const stored = localStorage.getItem(storageKey(deviceId));
  if (stored) return JSON.parse(stored) as Keypair;
  const privateKeyBytes = secp256k1.utils.randomPrivateKey();
  const publicKeyBytes = secp256k1.getPublicKey(privateKeyBytes, false);
  const keypair: Keypair = { privateKey: bytesToHex(privateKeyBytes), publicKey: bytesToHex(publicKeyBytes) };
  localStorage.setItem(storageKey(deviceId), JSON.stringify(keypair));
  return keypair;
}

export function clearKeypair(deviceId: string): void {
  localStorage.removeItem(storageKey(deviceId));
}
