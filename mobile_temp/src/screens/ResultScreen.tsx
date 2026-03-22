import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';

type Params =
  | { success: true; tx_id: string; amount: number; receiver_id: string }
  | { success: false; status: number; message?: string };

interface Props {
  route: { params: Params };
  navigation: { navigate: (s: string) => void };
}

function errorMsg(status: number, message?: string): string {
  if (message) return message;
  switch (status) {
    case 401: return 'Signature verification failed.';
    case 409: return 'Nonce mismatch — restart the app.';
    case 422: return 'Transaction held by risk engine.';
    default:  return `Payment failed (${status}).`;
  }
}

export default function ResultScreen({ route, navigation }: Props) {
  const p = route.params;
  const success = p.success;

  return (
    <View style={styles.container}>
      <View style={[styles.iconCircle, { backgroundColor: success ? '#e8f5e9' : '#ffebee' }]}>
        <Text style={styles.icon}>{success ? '✅' : '❌'}</Text>
      </View>

      <Text style={[styles.heading, !success && styles.errorHeading]}>
        {success ? 'Payment Sent!' : 'Payment Failed'}
      </Text>

      {success ? (
        <View style={styles.detailCard}>
          <Detail label="Amount" value={`₹${(p as { amount: number }).amount.toLocaleString('en-IN')}`} highlight />
          <Detail label="Transaction ID" value={(p as { tx_id: string }).tx_id} mono />
          <Detail label="Receiver" value={(p as { receiver_id: string }).receiver_id} mono />
          <View style={styles.statusBadge}>
            <Text style={styles.statusText}>⏳ Pending confirmation</Text>
          </View>
        </View>
      ) : (
        <View style={styles.detailCard}>
          <Text style={styles.errorMsg}>{errorMsg((p as { status: number }).status, (p as { message?: string }).message)}</Text>
        </View>
      )}

      <TouchableOpacity style={styles.btn} onPress={() => navigation.navigate('Main')}>
        <Text style={styles.btnText}>Back to Home</Text>
      </TouchableOpacity>
    </View>
  );
}

function Detail({ label, value, highlight, mono }: { label: string; value: string; highlight?: boolean; mono?: boolean }) {
  return (
    <View style={styles.detail}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={[styles.detailValue, highlight && styles.highlight, mono && styles.mono]} numberOfLines={1} ellipsizeMode="middle">
        {value}
      </Text>
    </View>
  );
}

const BLUE = '#1a73e8';
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f0f4ff', justifyContent: 'center', alignItems: 'center', padding: 24 },
  iconCircle: { width: 96, height: 96, borderRadius: 48, justifyContent: 'center', alignItems: 'center', marginBottom: 20 },
  icon: { fontSize: 48 },
  heading: { fontSize: 26, fontWeight: '800', color: '#111', marginBottom: 24 },
  errorHeading: { color: '#d32f2f' },
  detailCard: { backgroundColor: '#fff', borderRadius: 20, padding: 20, width: '100%', marginBottom: 28, elevation: 3 },
  detail: { marginBottom: 14 },
  detailLabel: { fontSize: 11, color: '#888', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2 },
  detailValue: { fontSize: 15, color: '#111', fontWeight: '600' },
  highlight: { fontSize: 28, fontWeight: '800', color: BLUE },
  mono: { fontFamily: 'monospace', fontSize: 12, color: '#555' },
  statusBadge: { backgroundColor: '#fff8e1', borderRadius: 8, padding: 10, marginTop: 8, alignItems: 'center' },
  statusText: { color: '#f57c00', fontWeight: '600', fontSize: 13 },
  errorMsg: { color: '#d32f2f', fontSize: 15, textAlign: 'center', lineHeight: 22 },
  btn: { backgroundColor: BLUE, borderRadius: 14, paddingVertical: 16, paddingHorizontal: 48, elevation: 3 },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
