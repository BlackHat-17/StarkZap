/**
 * Keystore — ECDSA secp256k1 keypair generation and secure storage.
 *
 * Uses AsyncStorage as a simulated secure store (replace with
 * react-native-keychain or Expo SecureStore in production).
 *
 * Requirements: 2.1, 2.2, 2.3, 2.4
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { secp256k1 } from '@noble/curves/secp256k1';
import { bytesToHex, hexToBytes } from '@noble/curves/abstract/utils';

export interface Keypair {
  publicKey: string;  // 65-byte uncompressed public key, hex
  privateKey: string; // 32-byte private key, hex
}

const storageKey = (deviceId: string) => `globepay:keypair:${deviceId}`;

/**
 * Return the existing keypair for `deviceId`, or generate and persist a new one.
 *
 * Requirements: 2.1, 2.2, 2.3, 2.4
 */
export async function getOrCreateKeypair(deviceId: string): Promise<Keypair> {
  const key = storageKey(deviceId);
  const stored = await AsyncStorage.getItem(key);

  if (stored) {
    return JSON.parse(stored) as Keypair;
  }

  // Generate a new secp256k1 keypair
  const privateKeyBytes = secp256k1.utils.randomPrivateKey();
  const publicKeyBytes = secp256k1.getPublicKey(privateKeyBytes, false); // uncompressed

  const keypair: Keypair = {
    privateKey: bytesToHex(privateKeyBytes),
    publicKey: bytesToHex(publicKeyBytes),
  };

  await AsyncStorage.setItem(key, JSON.stringify(keypair));
  return keypair;
}

/**
 * Remove the stored keypair for `deviceId` (e.g., on logout / device reset).
 */
export async function clearKeypair(deviceId: string): Promise<void> {
  await AsyncStorage.removeItem(storageKey(deviceId));
}
