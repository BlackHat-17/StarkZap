/**
 * QRScannerScreen — scan a QR code to extract receiver_id and optional amount.
 *
 * Uses a mock scanner (TextInput) since react-native-camera is not installed.
 * Replace the mock section with a real camera component in production.
 *
 * Requirements: 16.1, 16.2, 16.3
 */

import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';

interface QRPayload {
  receiver_id: string;
  amount?: number;
}

interface Props {
  navigation: {
    navigate: (screen: string, params?: Record<string, unknown>) => void;
  };
}

/**
 * Parse a QR string. Expected formats:
 *   - JSON: { "receiver_id": "...", "amount": 500 }
 *   - Plain user ID string (no amount)
 */
function parseQR(raw: string): QRPayload | null {
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed.receiver_id === 'string') {
      return {
        receiver_id: parsed.receiver_id,
        amount: typeof parsed.amount === 'number' ? parsed.amount : undefined,
      };
    }
  } catch {
    // Not JSON — treat as plain receiver_id
    const trimmed = raw.trim();
    if (trimmed.length > 0) {
      return { receiver_id: trimmed };
    }
  }
  return null;
}

export default function QRScannerScreen({ navigation }: Props) {
  const [mockInput, setMockInput] = useState('');
  const [error, setError] = useState('');

  function handleScan(raw: string) {
    setError('');
    const payload = parseQR(raw);
    if (!payload) {
      setError('Invalid QR code. Could not extract receiver information.');
      return;
    }
    navigation.navigate('Payment', {
      receiver_id: payload.receiver_id,
      amount: payload.amount,
    });
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Scan QR Code</Text>

      {/* Mock scanner — replace with <RNCamera> or <BarCodeScanner> in production */}
      <View style={styles.mockCamera}>
        <Text style={styles.mockLabel}>Mock QR Input</Text>
        <TextInput
          style={styles.input}
          placeholder='{"receiver_id":"user-uuid","amount":500}'
          value={mockInput}
          onChangeText={setMockInput}
          accessibilityLabel="QR code input"
        />
        <TouchableOpacity
          style={styles.button}
          onPress={() => handleScan(mockInput)}
          accessibilityRole="button"
        >
          <Text style={styles.buttonText}>Confirm Scan</Text>
        </TouchableOpacity>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: 'bold', marginBottom: 24, textAlign: 'center' },
  mockCamera: {
    borderWidth: 2, borderColor: '#1a73e8', borderRadius: 12,
    padding: 16, marginBottom: 16,
  },
  mockLabel: { color: '#888', marginBottom: 8, fontSize: 12 },
  input: {
    borderWidth: 1, borderColor: '#ccc', borderRadius: 8,
    padding: 10, marginBottom: 12, fontSize: 14,
  },
  button: {
    backgroundColor: '#1a73e8', borderRadius: 8,
    padding: 12, alignItems: 'center',
  },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  error: { color: '#d32f2f', textAlign: 'center', marginTop: 8 },
});
