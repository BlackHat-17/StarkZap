import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getOrCreateKeypair } from '../crypto/keystore';

const API = 'http://10.135.207.65:3000';
const DEVICE_ID = 'web-device-001';
const BLUE = '#1a73e8';

export default function LoginPage() {
  const nav = useNavigate();
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function requestOtp() {
    if (!phone.trim()) { setError('Enter a phone number.'); return; }
    setLoading(true); setError('');
    try {
      const res = await fetch(`${API}/auth/request-otp`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
      if (!res.ok) throw new Error('Failed to send OTP');
      setOtpSent(true);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }

  async function verifyOtp() {
    if (!otp.trim()) { setError('Enter the OTP.'); return; }
    setLoading(true); setError('');
    try {
      const res = await fetch(`${API}/auth/verify-otp`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, otp, device_id: DEVICE_ID }),
      });
      if (res.status === 401) { setError('Invalid OTP.'); return; }
      if (!res.ok) throw new Error('Verification failed');
      const data = await res.json();
      localStorage.setItem('globepay:jwt', data.token);
      localStorage.setItem('globepay:user_id', data.user_id ?? '');

      const keypair = getOrCreateKeypair(DEVICE_ID);
      const payload = JSON.parse(atob(data.token.split('.')[1]));
      const userId = payload.userId ?? payload.user_id;
      await fetch(`${API}/devices/register`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device_id: DEVICE_ID, user_id: userId, public_key: keypair.publicKey }),
      });
      localStorage.setItem(`globepay:nonce:${DEVICE_ID}`, '0');
      nav('/home');
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }

  return (
    <div style={s.root}>
      <div style={s.logo}>
        <div style={s.logoCircle}><span style={{ color: '#fff', fontSize: 36, fontWeight: 800 }}>G</span></div>
        <div style={{ fontSize: 28, fontWeight: 800, color: '#111' }}>GlobePay</div>
        <div style={{ fontSize: 13, color: '#888', marginTop: 4 }}>Fast · Secure · Global</div>
      </div>
      <div style={s.card}>
        <div style={s.cardTitle}>{otpSent ? 'Enter OTP' : 'Sign In'}</div>
        <div style={s.cardSub}>{otpSent ? `Code sent to ${phone}` : 'Enter your phone number'}</div>
        {!otpSent
          ? <input style={s.input} placeholder="+91 98765 43210" value={phone} onChange={e => setPhone(e.target.value)} type="tel" />
          : <input style={{ ...s.input, fontSize: 24, letterSpacing: 8, textAlign: 'center' }} placeholder="123456" value={otp} onChange={e => setOtp(e.target.value)} maxLength={6} type="number" autoFocus />
        }
        {error && <div style={s.error}>{error}</div>}
        <button style={s.btn} onClick={otpSent ? verifyOtp : requestOtp} disabled={loading}>
          {loading ? '...' : otpSent ? 'Verify OTP' : 'Send OTP'}
        </button>
        {otpSent && <button style={s.link} onClick={() => { setOtpSent(false); setOtp(''); setError(''); }}>← Change number</button>}
      </div>
      <div style={{ textAlign: 'center', color: '#bbb', fontSize: 12, marginTop: 24 }}>OTP for testing is always 123456</div>
    </div>
  );
}

const s: Record<string, React.CSSProperties> = {
  root: { minHeight: '100vh', background: '#f0f4ff', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', padding: 24 },
  logo: { display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 32 },
  logoCircle: { width: 72, height: 72, borderRadius: 36, background: '#1a73e8', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 12, boxShadow: '0 4px 16px rgba(26,115,232,0.3)' },
  card: { background: '#fff', borderRadius: 20, padding: 28, width: '100%', maxWidth: 400, boxShadow: '0 4px 20px rgba(0,0,0,0.08)' },
  cardTitle: { fontSize: 20, fontWeight: 700, color: '#111', marginBottom: 4 },
  cardSub: { fontSize: 13, color: '#888', marginBottom: 20 },
  input: { width: '100%', border: '1.5px solid #e0e0e0', borderRadius: 12, padding: '14px', fontSize: 16, color: '#111', marginBottom: 8, outline: 'none' },
  error: { color: '#d32f2f', fontSize: 13, marginBottom: 8, textAlign: 'center' },
  btn: { width: '100%', background: '#1a73e8', color: '#fff', border: 'none', borderRadius: 12, padding: '16px', fontSize: 16, fontWeight: 700, cursor: 'pointer', marginTop: 8 },
  link: { background: 'none', border: 'none', color: '#1a73e8', cursor: 'pointer', width: '100%', marginTop: 12, fontSize: 14 },
};
