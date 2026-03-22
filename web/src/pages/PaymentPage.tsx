import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { v4 as uuidv4 } from 'uuid';
import { computeCommitment, signCommitment } from '../crypto/signer';
import { getOrCreateKeypair } from '../crypto/keystore';

const API = 'http://10.135.207.65:3000';
const CHAIN_ID = 'starknet-mainnet';
const DEVICE_ID = 'web-device-001';

interface Breakdown {
  amount_inr: number; fx_rate: number; platform_fee: number;
  fx_fee: number; tax: { type: string; rate: number; amount: number }; total_payable: number;
}

export default function PaymentPage() {
  const nav = useNavigate();
  const loc = useLocation();
  const state = (loc.state ?? {}) as { receiver_id?: string; amount?: number };

  const [receiverId, setReceiverId] = useState(state.receiver_id ?? '');
  const [amount, setAmount] = useState(state.amount ? String(state.amount) : '');
  const [breakdown, setBreakdown] = useState<Breakdown | null>(null);
  const [loadingBd, setLoadingBd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const fetchBreakdown = useCallback(async () => {
    const amtNum = parseFloat(amount);
    if (!receiverId || isNaN(amtNum) || amtNum <= 0) { setBreakdown(null); return; }
    setLoadingBd(true); setError('');
    try {
      const token = localStorage.getItem('globepay:jwt');
      const params = new URLSearchParams({ amount: String(amtNum), country: 'US', pan: 'AAAAA0000A', yearly_remittance: '0', purpose: 'other' });
      const res = await fetch(`${API}/breakdown?${params}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('Failed to fetch breakdown');
      setBreakdown(await res.json());
    } catch (e) { setError((e as Error).message); }
    finally { setLoadingBd(false); }
  }, [amount, receiverId]);

  useEffect(() => { const t = setTimeout(fetchBreakdown, 500); return () => clearTimeout(t); }, [fetchBreakdown]);

  async function handleConfirm() {
    if (!breakdown) return;
    setSubmitting(true); setError('');
    try {
      const token = localStorage.getItem('globepay:jwt')!;
      const keypair = getOrCreateKeypair(DEVICE_ID);
      const payload = JSON.parse(atob(token.split('.')[1]));
      const senderId: string = payload.userId ?? payload.user_id;
      const txId = uuidv4();
      const nonce = Number(localStorage.getItem(`globepay:nonce:${DEVICE_ID}`) ?? '0');
      const timestamp = Date.now();
      const commitment = computeCommitment({ tx_id: txId, sender_id: senderId, receiver_id: receiverId, amount: breakdown.amount_inr, nonce, device_id: DEVICE_ID, timestamp, chain_id: CHAIN_ID });
      const signature = signCommitment(commitment, keypair.privateKey);
      const res = await fetch(`${API}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ tx_id: txId, sender_id: senderId, receiver_id: receiverId, amount: breakdown.amount_inr, device_id: DEVICE_ID, nonce, timestamp, chain_id: CHAIN_ID, tx_commitment: commitment, signature }),
      });
      if (res.ok) {
        localStorage.setItem(`globepay:nonce:${DEVICE_ID}`, String(nonce + 1));
        nav('/result', { state: { success: true, tx_id: txId, amount: breakdown.amount_inr, receiver_id: receiverId } });
      } else {
        const body = await res.json();
        nav('/result', { state: { success: false, status: res.status, message: body.error } });
      }
    } catch (e) { setError((e as Error).message); }
    finally { setSubmitting(false); }
  }

  return (
    <div style={s.page}>
      <div style={s.title}>Send Money</div>
      <label style={s.label}>To (Receiver ID)</label>
      <input style={s.input} placeholder="Paste receiver user ID" value={receiverId} onChange={e => setReceiverId(e.target.value)} />
      <label style={s.label}>Amount (₹ INR)</label>
      <input style={{ ...s.input, fontSize: 28, fontWeight: 700, color: '#1a73e8' }} placeholder="0" type="number" value={amount} onChange={e => setAmount(e.target.value)} />

      {loadingBd && <div style={{ color: '#888', margin: '16px 0' }}>Calculating fees...</div>}

      {breakdown && (
        <div style={s.breakdown}>
          <div style={s.bdTitle}>Fee Breakdown</div>
          <Row label="Amount" value={`₹${breakdown.amount_inr.toLocaleString('en-IN')}`} />
          <Row label="FX Rate" value={`1 USD = ₹${breakdown.fx_rate}`} />
          <Row label="Platform Fee" value={`₹${breakdown.platform_fee.toFixed(2)}`} />
          <Row label="FX Fee" value={`₹${breakdown.fx_fee.toFixed(2)}`} />
          <Row label={`${breakdown.tax.type} (${(breakdown.tax.rate * 100).toFixed(0)}%)`} value={`₹${breakdown.tax.amount.toFixed(2)}`} />
          <hr style={{ border: 'none', borderTop: '1px solid #f0f0f0', margin: '8px 0' }} />
          <Row label="Total Payable" value={`₹${breakdown.total_payable.toFixed(2)}`} bold />
        </div>
      )}

      {error && <div style={s.error}>{error}</div>}
      <button style={{ ...s.btn, opacity: (!breakdown || submitting) ? 0.5 : 1 }} onClick={handleConfirm} disabled={!breakdown || submitting}>
        {submitting ? 'Processing...' : 'Confirm & Pay →'}
      </button>
    </div>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
      <span style={{ color: '#666', fontSize: bold ? 16 : 14, fontWeight: bold ? 800 : 400 }}>{label}</span>
      <span style={{ color: '#111', fontSize: bold ? 16 : 14, fontWeight: bold ? 800 : 400 }}>{value}</span>
    </div>
  );
}

const s: Record<string, React.CSSProperties> = {
  page: { padding: 20, paddingBottom: 40, maxWidth: 480, margin: '0 auto' },
  title: { fontSize: 22, fontWeight: 800, color: '#111', marginBottom: 24 },
  label: { fontSize: 12, fontWeight: 600, color: '#666', textTransform: 'uppercase', letterSpacing: 0.5, display: 'block', marginBottom: 6 },
  input: { width: '100%', background: '#fff', border: 'none', borderRadius: 12, padding: 14, fontSize: 15, color: '#111', marginBottom: 16, boxShadow: '0 1px 4px rgba(0,0,0,0.06)', outline: 'none' },
  breakdown: { background: '#fff', borderRadius: 16, padding: 18, marginBottom: 16, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' },
  bdTitle: { fontSize: 13, fontWeight: 700, color: '#666', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12 },
  error: { color: '#d32f2f', textAlign: 'center', marginBottom: 12, fontSize: 13 },
  btn: { width: '100%', background: '#1a73e8', color: '#fff', border: 'none', borderRadius: 14, padding: 18, fontSize: 16, fontWeight: 700, cursor: 'pointer' },
};
