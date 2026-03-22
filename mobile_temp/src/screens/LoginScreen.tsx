import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, KeyboardAvoidingView,
  Platform, ScrollView,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getOrCreateKeypair } from '../crypto/keystore';

const API_BASE = 'http://10.135.207.65:3000';
const DEVICE_ID = 'mobile-device-001';

interface Props {
  navigation: { navigate: (s: string) => void };
}

export default function LoginScreen({ navigation }: Props) {
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleRequestOtp() {
    if (!phone.trim()) { setError('Enter a phone number.'); return; }
    setLoading(true); setError('');
    try {
      const res = await fetch(`${API_BASE}/auth/request-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
      if (!res.ok) throw new Error('Failed to send OTP');
      setOtpSent(true);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }

  async function handleVerifyOtp() {
    if (!otp.trim()) { setError('Enter the OTP.'); return; }
    setLoading(true); setError('');
    try {
      const res = await fetch(`${API_BASE}/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, otp, device_id: DEVICE_ID }),
      });
      if (res.status === 401) { setError('Invalid OTP. Try again.'); return; }
      if (!res.ok) throw new Error('Verification failed');

      const data = await res.json();
      await AsyncStorage.setItem('globepay:jwt', data.token);
      await AsyncStorage.setItem('globepay:user_id', data.user_id ?? '');

      // Register device keypair (upsert — resets nonce on backend)
      const keypair = await getOrCreateKeypair(DEVICE_ID);
      const jwtPayload = JSON.parse(atob(data.token.split('.')[1]));
      const userId = jwtPayload.userId ?? jwtPayload.user_id;
      await fetch(`${API_BASE}/devices/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device_id: DEVICE_ID, user_id: userId, public_key: keypair.publicKey }),
      });
      // Reset local nonce to match backend (device registration resets nonce to 0)
      await AsyncStorage.setItem(`globepay:nonce:${DEVICE_ID}`, '0');

      navigation.navigate('Main');
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        {/* Logo area */}
        <View style={styles.logoArea}>
          <View style={styles.logoCircle}>
            <Text style={styles.logoText}>G</Text>
          </View>
          <Text style={styles.appName}>GlobePay</Text>
          <Text style={styles.tagline}>Fast · Secure · Global</Text>
        </View>

        {/* Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{otpSent ? 'Enter OTP' : 'Sign In'}</Text>
          <Text style={styles.cardSub}>
            {otpSent
              ? `We sent a code to ${phone}`
              : 'Enter your phone number to continue'}
          </Text>

          {!otpSent ? (
            <TextInput
              style={styles.input}
              placeholder="+91 98765 43210"
              placeholderTextColor="#aaa"
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
              autoFocus
            />
          ) : (
            <TextInput
              style={[styles.input, styles.otpInput]}
              placeholder="123456"
              placeholderTextColor="#aaa"
              keyboardType="number-pad"
              value={otp}
              onChangeText={setOtp}
              maxLength={6}
              autoFocus
            />
          )}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          {loading ? (
            <ActivityIndicator color="#1a73e8" style={{ marginTop: 16 }} />
          ) : (
            <TouchableOpacity
              style={styles.btn}
              onPress={otpSent ? handleVerifyOtp : handleRequestOtp}
            >
              <Text style={styles.btnText}>{otpSent ? 'Verify OTP' : 'Send OTP'}</Text>
            </TouchableOpacity>
          )}

          {otpSent && (
            <TouchableOpacity onPress={() => { setOtpSent(false); setOtp(''); setError(''); }}>
              <Text style={styles.back}>← Change number</Text>
            </TouchableOpacity>
          )}
        </View>

        <Text style={styles.footer}>OTP for testing is always 123456</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const BLUE = '#1a73e8';
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f0f4ff' },
  container: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  logoArea: { alignItems: 'center', marginBottom: 32 },
  logoCircle: {
    width: 72, height: 72, borderRadius: 36,
    backgroundColor: BLUE, justifyContent: 'center', alignItems: 'center',
    marginBottom: 12, elevation: 6,
  },
  logoText: { color: '#fff', fontSize: 36, fontWeight: '800' },
  appName: { fontSize: 28, fontWeight: '800', color: '#111' },
  tagline: { fontSize: 13, color: '#888', marginTop: 4 },
  card: {
    backgroundColor: '#fff', borderRadius: 20,
    padding: 24, elevation: 4,
  },
  cardTitle: { fontSize: 20, fontWeight: '700', color: '#111', marginBottom: 4 },
  cardSub: { fontSize: 13, color: '#888', marginBottom: 20 },
  input: {
    borderWidth: 1.5, borderColor: '#e0e0e0', borderRadius: 12,
    padding: 14, fontSize: 16, color: '#111', marginBottom: 8,
  },
  otpInput: { fontSize: 24, letterSpacing: 8, textAlign: 'center' },
  error: { color: '#d32f2f', fontSize: 13, marginBottom: 8, textAlign: 'center' },
  btn: {
    backgroundColor: BLUE, borderRadius: 12,
    padding: 16, alignItems: 'center', marginTop: 8,
  },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  back: { color: BLUE, textAlign: 'center', marginTop: 16, fontSize: 14 },
  footer: { textAlign: 'center', color: '#bbb', fontSize: 12, marginTop: 24 },
});
