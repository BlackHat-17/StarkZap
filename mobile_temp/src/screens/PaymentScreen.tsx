import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, ScrollView, ActivityIndicator,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { v4 as uuidv4 } from 'uuid';
import { computeCommitment, signCommitment, requireBiometricOrPIN } from '../crypto/signer';
import { getOrCreateKeypair } from '../crypto/keystore';

const API_BASE = 'http://10.135.207.65:3000';
const CHAIN_ID = 'starknet-mainnet';
const DEVICE_ID = 'mobile-device-001';

interface Breakdown {
  amount_inr: number; usd_amount: number; fx_rate: number;
  platform_fee: number; fx_fee: number;
  tax: { type: string; rate: number; amount: number };
  total_payable: number;
}

interface Props {
  route: { params?: { receiver_id?: string; amount?: number } };
  navigation: { navigate: (s: string, p?: Record<string, unknown>) => void; goBack: () => void };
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
    if (!receiverId || isNaN(amtNum) || amtNum <= 0) { setBreakdown(null); return; }
    setLoadingBreakdown(true); setError('');
    try {
      const token = await AsyncStorage.getItem('globepay:jwt');
      const params = new URLSearchParams({
        amount: String(amtNum), country: 'US', pan: 'AAAAA0000A',
        yearly_remittance: '0', purpose: 'other',
      });
      const res = await fetch(`${API_BASE}/breakdown?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to fetch breakdown');
      setBreakdown(await res.json());
    } catch (e) { setError((e as Error).message); }
    finally { setLoadingBreakdown(false); }
  }, [amount, receiverId]);

  useEffect(() => {
    const t = setTimeout(fetchBreakdown, 500);
    return () => clearTimeout(t);
  }, [fetchBreakdown]);

  async function handleConfirm() {
    if (!breakdown) return;
    setSubmitting(true); setError('');
    try {
      await requireBiometricOrPIN();
      const token = await AsyncStorage.getItem('globepay:jwt');
      const keypair = await getOrCreateKeypair(DEVICE_ID);
      const jwtPayload = JSON.parse(atob(token!.split('.')[1]));
      const senderId: string = jwtPayload.userId ?? jwtPayload.user_id;
      const txId = uuidv4();
      const nonce = Number(await AsyncStorage.getItem(`globepay:nonce:${DEVICE_ID}`) ?? '0');
      const timestamp = Date.now();
      const commitment = computeCommitment({
        tx_id: txId, sender_id: senderId, receiver_id: receiverId,
        amount: breakdown.amount_inr, nonce, device_id: DEVICE_ID, timestamp, chain_id: CHAIN_ID,
      });
      const signature = signCommitment(commitment, keypair.privateKey);
      const res = await fetch(`${API_BASE}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          tx_id: txId, sender_id: senderId, receiver_id: receiverId,
          amount: breakdown.amount_inr, device_id: DEVICE_ID, nonce, timestamp,
          chain_id: CHAIN_ID, tx_commitment: commitment, signature,
        }),
      });
      if (res.ok) {
        await AsyncStorage.setItem(`globepay:nonce:${DEVICE_ID}`, String(nonce + 1));
        navigation.navigate('Result', { success: true, tx_id: txId, amount: breakdown.amount_inr, receiver_id: receiverId });
      } else {
        const body = await res.json();
        navigation.navigate('Result', { success: false, status: res.status, message: body.error });
      }
    } catch (e) { setError((e as Error).message); }
    finally { setSubmitting(false); }
  }

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
      <Text style={styles.title}>Send Money</Text>

      <View style={styles.field}>
        <Text style={styles.label}>To (Receiver ID)</Text>
        <TextInput
          style={styles.input}
          placeholder="Paste receiver user ID"
          placeholderTextColor="#aaa"
          value={receiverId}
          onChangeText={setReceiverId}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Amount (₹ INR)</Text>
        <TextInput
          style={[styles.input, styles.amountInput]}
          placeholder="0"
          placeholderTextColor="#aaa"
          keyboardType="numeric"
          value={amount}
          onChangeText={setAmount}
        />
      </View>

      {loadingBreakdown && <ActivityIndicator color="#1a73e8" style={{ marginVertical: 16 }} />}

      {breakdown && (
        <View style={styles.breakdown}>
          <Text style={styles.breakdownTitle}>Fee Breakdown</Text>
          <Row label="Amount" value={`₹${breakdown.amount_inr.toLocaleString('en-IN')}`} />
          <Row label="FX Rate" value={`1 USD = ₹${breakdown.fx_rate}`} />
          <Row label="Platform Fee" value={`₹${breakdown.platform_fee.toFixed(2)}`} />
          <Row label="FX Fee" value={`₹${breakdown.fx_fee.toFixed(2)}`} />
          <Row label={`${breakdown.tax.type} (${(breakdown.tax.rate * 100).toFixed(0)}%)`} value={`₹${breakdown.tax.amount.toFixed(2)}`} />
          <View style={styles.divider} />
          <Row label="Total Payable" value={`₹${breakdown.total_payable.toFixed(2)}`} bold />
        </View>
      )}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <TouchableOpacity
        style={[styles.btn, (!breakdown || submitting) && styles.btnDisabled]}
        onPress={handleConfirm}
        disabled={!breakdown || submitting}
      >
        {submitting
          ? <ActivityIndicator color="#fff" />
          : <Text style={styles.btnText}>Confirm & Pay  →</Text>
        }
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

const BLUE = '#1a73e8';
const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#f0f4ff' },
  container: { padding: 20, paddingBottom: 40 },
  title: { fontSize: 22, fontWeight: '800', color: '#111', marginBottom: 24 },
  field: { marginBottom: 16 },
  label: { fontSize: 12, fontWeight: '600', color: '#666', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: {
    backgroundColor: '#fff', borderRadius: 12, padding: 14,
    fontSize: 15, color: '#111', elevation: 1,
  },
  amountInput: { fontSize: 28, fontWeight: '700', color: BLUE },
  breakdown: { backgroundColor: '#fff', borderRadius: 16, padding: 18, marginBottom: 16, elevation: 2 },
  breakdownTitle: { fontSize: 13, fontWeight: '700', color: '#666', marginBottom: 12, textTransform: 'uppercase', letterSpacing: 0.5 },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  rowLabel: { color: '#666', fontSize: 14 },
  rowValue: { color: '#111', fontSize: 14 },
  bold: { fontWeight: '800', color: '#111', fontSize: 16 },
  divider: { height: 1, backgroundColor: '#f0f0f0', marginVertical: 8 },
  error: { color: '#d32f2f', textAlign: 'center', marginBottom: 12, fontSize: 13 },
  btn: { backgroundColor: BLUE, borderRadius: 14, padding: 18, alignItems: 'center', elevation: 3 },
  btnDisabled: { backgroundColor: '#90bef5' },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
