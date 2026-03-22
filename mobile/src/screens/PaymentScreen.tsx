/**
 * PaymentScreen — amount entry, breakdown display, and payment confirmation.
 *
 * Requirements: 3.5, 4.1, 4.2, 4.3, 4.4
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { v4 as uuidv4 } from 'uuid';
import { computeCommitment, signCommitment, requireBiometricOrPIN } from '../crypto/signer';
import { getOrCreateKeypair } from '../crypto/keystore';

const API_BASE = process.env.API_BASE ?? 'http://10.135.207.65:3000';
const CHAIN_ID = 'starknet-mainnet';
const DEVICE_ID = 'mobile-device-001'; // In production, derive from device fingerprint

interface Breakdown {
  amount_inr: number;
  usd_amount: number;
  fx_rate: number;
  platform_fee: number;
  fx_fee: number;
  tax: { type: string; rate: number; amount: number };
  total_payable: number;
}

interface Props {
  route: { params?: { receiver_id?: string; amount?: number } };
  navigation: { navigate: (screen: string, params?: Record<string, unknown>) => void };
}

export default function PaymentScreen({ route, navigation }: Props) {
  const [receiverId, setReceiverId] = useState(route.params?.receiver_id ?? '');
  const [amount, setAmount] = useState(route.params?.amount ? String(route.params.amount) : '');
  const [breakdown, setBreakdown] = useState<Breakdown | null>(null);
  const [loadingBreakdown, setLoadingBreakdown] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const fetchBreakdown = useCallback(async () => {
    const amtNum = parseFloat(amount);
    if (!receiverId || isNaN(amtNum) || amtNum <= 0) {
      setBreakdown(null);
      return;
    }
    setLoadingBreakdown(true);
    setError('');
    try {
      const token = await AsyncStorage.getItem('globepay:jwt');
      const params = new URLSearchParams({
        amount: String(amtNum),
        country: 'US',
        pan: 'AAAAA0000A',
        yearly_remittance: '0',
        purpose: 'other',
      });
      const res = await fetch(`${API_BASE}/breakdown?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to fetch breakdown');
      setBreakdown(await res.json());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoadingBreakdown(false);
    }
  }, [amount, receiverId]);

  useEffect(() => {
    const timer = setTimeout(fetchBreakdown, 500);
    return () => clearTimeout(timer);
  }, [fetchBreakdown]);

  async function handleConfirm() {
    if (!breakdown) return;
    setSubmitting(true);
    setError('');
    try {
      await requireBiometricOrPIN();

      const token = await AsyncStorage.getItem('globepay:jwt');
      const keypair = await getOrCreateKeypair(DEVICE_ID);

      // Derive sender_id from stored JWT (decode payload)
      const jwtPayload = JSON.parse(atob(token!.split('.')[1]));
      const senderId: string = jwtPayload.user_id;

      const txId = uuidv4();
      const nonce = Number(await AsyncStorage.getItem(`globepay:nonce:${DEVICE_ID}`) ?? '0');
      const timestamp = Date.now();

      const commitment = computeCommitment({
        tx_id: txId,
        sender_id: senderId,
        receiver_id: receiverId,
        amount: breakdown.amount_inr,
        nonce,
        device_id: DEVICE_ID,
        timestamp,
        chain_id: CHAIN_ID,
      });

      const signature = signCommitment(commitment, keypair.privateKey);

      const res = await fetch(`${API_BASE}/send`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          tx_id: txId,
          sender_id: senderId,
          receiver_id: receiverId,
          amount: breakdown.amount_inr,
          device_id: DEVICE_ID,
          nonce,
          timestamp,
          chain_id: CHAIN_ID,
          tx_commitment: commitment,
          signature,
        }),
      });

      if (res.ok) {
        await AsyncStorage.setItem(`globepay:nonce:${DEVICE_ID}`, String(nonce + 1));
        navigation.navigate('Result', {
          success: true,
          tx_id: txId,
          amount: breakdown.amount_inr,
          receiver_id: receiverId,
        });
      } else {
        navigation.navigate('Result', { success: false, status: res.status });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Send Payment</Text>

      <TextInput
        style={styles.input}
        placeholder="Receiver ID"
        value={receiverId}
        onChangeText={setReceiverId}
        accessibilityLabel="Receiver ID"
      />
      <TextInput
        style={styles.input}
        placeholder="Amount (INR)"
        keyboardType="numeric"
        value={amount}
        onChangeText={setAmount}
        accessibilityLabel="Amount in INR"
      />

      {loadingBreakdown && <ActivityIndicator style={{ marginVertical: 12 }} />}

      {breakdown && (
        <View style={styles.breakdown}>
          <Text style={styles.breakdownTitle}>Breakdown</Text>
          <Row label="Amount (INR)" value={`₹${breakdown.amount_inr}`} />
          <Row label="USD Amount" value={`$${breakdown.usd_amount.toFixed(2)}`} />
          <Row label="FX Rate" value={`1 USD = ₹${breakdown.fx_rate}`} />
          <Row label="Platform Fee" value={`₹${breakdown.platform_fee.toFixed(2)}`} />
          <Row label="FX Fee" value={`₹${breakdown.fx_fee.toFixed(2)}`} />
          <Row label={`Tax (${breakdown.tax.type} ${(breakdown.tax.rate * 100).toFixed(1)}%)`} value={`₹${breakdown.tax.amount.toFixed(2)}`} />
          <Row label="Total Payable" value={`₹${breakdown.total_payable.toFixed(2)}`} bold />
        </View>
      )}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <TouchableOpacity
        style={[styles.button, (!breakdown || submitting) && styles.buttonDisabled]}
        onPress={handleConfirm}
        disabled={!breakdown || submitting}
        accessibilityRole="button"
      >
        {submitting ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.buttonText}>Confirm & Pay</Text>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, bold && styles.bold]}>{label}</Text>
      <Text style={[styles.rowValue, bold && styles.bold]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24 },
  title: { fontSize: 22, fontWeight: 'bold', marginBottom: 20, textAlign: 'center' },
  input: {
    borderWidth: 1, borderColor: '#ccc', borderRadius: 8,
    padding: 12, marginBottom: 12, fontSize: 15,
  },
  breakdown: {
    borderWidth: 1, borderColor: '#e0e0e0', borderRadius: 10,
    padding: 16, marginBottom: 16, backgroundColor: '#f9f9f9',
  },
  breakdownTitle: { fontWeight: '700', fontSize: 15, marginBottom: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  rowLabel: { color: '#555', fontSize: 14 },
  rowValue: { color: '#222', fontSize: 14 },
  bold: { fontWeight: '700' },
  button: {
    backgroundColor: '#1a73e8', borderRadius: 8,
    padding: 14, alignItems: 'center', marginTop: 8,
  },
  buttonDisabled: { backgroundColor: '#90bef5' },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  error: { color: '#d32f2f', textAlign: 'center', marginBottom: 12 },
});
