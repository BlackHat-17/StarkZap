/**
 * ResultScreen — display payment success or error after POST /send.
 *
 * Requirements: 17.1, 17.2, 17.3
 */

import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';

interface SuccessParams {
  success: true;
  tx_id: string;
  amount: number;
  receiver_id: string;
}

interface ErrorParams {
  success: false;
  status: number;
}

type Params = SuccessParams | ErrorParams;

interface Props {
  route: { params: Params };
  navigation: { navigate: (screen: string) => void };
}

/** Map HTTP status codes to user-friendly messages. */
function errorMessage(status: number): string {
  switch (status) {
    case 401: return 'Signature verification failed. Please try again.';
    case 409: return 'Nonce mismatch — your device may be out of sync. Please restart the app.';
    case 422: return 'Transaction held by risk engine. Please contact support.';
    default:  return `Payment failed (error ${status}). Please try again.`;
  }
}

export default function ResultScreen({ route, navigation }: Props) {
  const params = route.params;

  return (
    <View style={styles.container}>
      {params.success ? (
        <>
          <Text style={styles.icon}>✅</Text>
          <Text style={styles.heading}>Payment Sent</Text>
          <Text style={styles.label}>Transaction ID</Text>
          <Text style={styles.value}>{params.tx_id}</Text>
          <Text style={styles.label}>Amount</Text>
          <Text style={styles.value}>₹{params.amount}</Text>
          <Text style={styles.label}>Receiver</Text>
          <Text style={styles.value}>{params.receiver_id}</Text>
          <Text style={styles.status}>Status: pending</Text>
        </>
      ) : (
        <>
          <Text style={styles.icon}>❌</Text>
          <Text style={[styles.heading, styles.errorHeading]}>Payment Failed</Text>
          <Text style={styles.errorMessage}>{errorMessage(params.status)}</Text>
        </>
      )}

      <TouchableOpacity
        style={styles.button}
        onPress={() => navigation.navigate('Home')}
        accessibilityRole="button"
      >
        <Text style={styles.buttonText}>Back to Home</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  icon: { fontSize: 56, marginBottom: 16 },
  heading: { fontSize: 24, fontWeight: 'bold', marginBottom: 24, color: '#1a73e8' },
  errorHeading: { color: '#d32f2f' },
  label: { color: '#888', fontSize: 13, marginTop: 12 },
  value: { color: '#222', fontSize: 15, fontWeight: '600' },
  status: { marginTop: 16, color: '#f57c00', fontWeight: '600' },
  errorMessage: { color: '#555', fontSize: 15, textAlign: 'center', lineHeight: 22 },
  button: {
    marginTop: 36, backgroundColor: '#1a73e8', borderRadius: 8,
    paddingVertical: 12, paddingHorizontal: 32,
  },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
