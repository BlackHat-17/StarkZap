import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, Dimensions, KeyboardAvoidingView, Platform,
} from 'react-native';

const { width } = Dimensions.get('window');
const FRAME = width * 0.65;

interface Props {
  navigation: { navigate: (s: string, p?: Record<string, unknown>) => void };
}

function parseQR(raw: string): { receiver_id: string; amount?: number } | null {
  try {
    const p = JSON.parse(raw);
    if (typeof p.receiver_id === 'string') return { receiver_id: p.receiver_id, amount: p.amount };
  } catch {}
  const t = raw.trim();
  return t.length > 0 ? { receiver_id: t } : null;
}

export default function QRScannerScreen({ navigation }: Props) {
  const [showInput, setShowInput] = useState(false);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');

  function handleScan(raw: string) {
    setError('');
    const payload = parseQR(raw);
    if (!payload) { setError('Invalid QR — could not extract receiver.'); return; }
    navigation.navigate('Payment', { receiver_id: payload.receiver_id, amount: payload.amount });
  }

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Dark camera background */}
      <View style={styles.camera}>
        {/* Top overlay */}
        <View style={styles.overlayTop}>
          <Text style={styles.hint}>Point camera at a GlobePay QR code</Text>
        </View>

        {/* Scan frame */}
        <View style={styles.frameRow}>
          <View style={styles.overlayFill} />
          <View style={{ width: FRAME }}>
            <View style={styles.frame}>
              {/* Corner brackets */}
              <View style={[styles.corner, styles.tl]} />
              <View style={[styles.corner, styles.tr]} />
              <View style={[styles.corner, styles.bl]} />
              <View style={[styles.corner, styles.br]} />
              {/* Scan line animation placeholder */}
              <View style={styles.scanLine} />
            </View>
          </View>
          <View style={styles.overlayFill} />
        </View>

        {/* Bottom overlay */}
        <View style={styles.overlayBottom}>
          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <TouchableOpacity
            style={styles.toggleBtn}
            onPress={() => { setShowInput(v => !v); setError(''); }}
          >
            <Text style={styles.toggleText}>
              {showInput ? '📷  Use Camera' : '⌨️  Enter ID manually'}
            </Text>
          </TouchableOpacity>

          {showInput && (
            <View style={styles.inputBox}>
              <TextInput
                style={styles.input}
                placeholder='Receiver ID or {"receiver_id":"...","amount":500}'
                placeholderTextColor="#aaa"
                value={input}
                onChangeText={setInput}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                style={[styles.goBtn, !input.trim() && styles.goBtnDisabled]}
                onPress={() => handleScan(input)}
                disabled={!input.trim()}
              >
                <Text style={styles.goBtnText}>Go →</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const BLUE = '#1a73e8';
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  camera: { flex: 1, backgroundColor: '#111' },
  overlayTop: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 20,
  },
  hint: { color: 'rgba(255,255,255,0.8)', fontSize: 14 },
  frameRow: { flexDirection: 'row', height: FRAME },
  overlayFill: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  frame: {
    width: FRAME, height: FRAME,
    borderColor: 'transparent',
    position: 'relative',
  },
  corner: {
    position: 'absolute', width: 28, height: 28,
    borderColor: '#fff', borderWidth: 3,
  },
  tl: { top: 0, left: 0, borderRightWidth: 0, borderBottomWidth: 0, borderTopLeftRadius: 6 },
  tr: { top: 0, right: 0, borderLeftWidth: 0, borderBottomWidth: 0, borderTopRightRadius: 6 },
  bl: { bottom: 0, left: 0, borderRightWidth: 0, borderTopWidth: 0, borderBottomLeftRadius: 6 },
  br: { bottom: 0, right: 0, borderLeftWidth: 0, borderTopWidth: 0, borderBottomRightRadius: 6 },
  scanLine: {
    position: 'absolute', top: '50%', left: 8, right: 8,
    height: 2, backgroundColor: BLUE, opacity: 0.8,
  },
  overlayBottom: {
    flex: 1.2, backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center', paddingTop: 24, paddingHorizontal: 24,
  },
  errorText: { color: '#ff6b6b', marginBottom: 12, textAlign: 'center' },
  toggleBtn: {
    backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 24,
    paddingVertical: 10, paddingHorizontal: 22, marginBottom: 16,
  },
  toggleText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  inputBox: { width: '100%', gap: 10 },
  input: {
    backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 12,
    padding: 14, color: '#fff', fontSize: 13,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)',
  },
  goBtn: {
    backgroundColor: BLUE, borderRadius: 12,
    padding: 14, alignItems: 'center',
  },
  goBtnDisabled: { backgroundColor: 'rgba(26,115,232,0.4)' },
  goBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
