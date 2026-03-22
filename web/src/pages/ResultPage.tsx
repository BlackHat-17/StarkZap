import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';

const BLUE = '#1a73e8';

export default function ResultPage() {
  const nav = useNavigate();
  const loc = useLocation();
  const p = (loc.state ?? {}) as { success?: boolean; tx_id?: string; amount?: number; receiver_id?: string; status?: number; message?: string };
  const success = !!p.success;

  function errMsg() {
    if (p.message) return p.message;
    switch (p.status) {
      case 401: return 'Signature verification failed.';
      case 409: return 'Nonce mismatch — refresh the page.';
      case 422: return 'Transaction held by risk engine.';
      default: return `Payment failed (${p.status}).`;
    }
  }

  return (
    <div style={s.page}>
      <div style={{ ...s.circle, background: success ? '#e8f5e9' : '#ffebee' }}>
        <span style={{ fontSize: 48 }}>{success ? '✅' : '❌'}</span>
      </div>
      <div style={{ ...s.heading, color: success ? '#111' : '#d32f2f' }}>{success ? 'Payment Sent!' : 'Payment Failed'}</div>
      <div style={s.card}>
        {success ? (
          <>
            <Detail label="Amount" value={`₹${(p.amount ?? 0).toLocaleString('en-IN')}`} highlight />
            <Detail label="Transaction ID" value={p.tx_id ?? ''} mono />
            <Detail label="Receiver" value={p.receiver_id ?? ''} mono />
            <div style={s.badge}>⏳ Committed</div>
          </>
        ) : (
          <div style={{ color: '#d32f2f', fontSize: 15, textAlign: 'center', lineHeight: 1.5 }}>{errMsg()}</div>
        )}
      </div>
      <button style={s.btn} onClick={() => nav('/home')}>Back to Home</button>
    </div>
  );
}

function Detail({ label, value, highlight, mono }: { label: string; value: string; highlight?: boolean; mono?: boolean }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 11, color: '#888', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2 }}>{label}</div>
      <div style={{ fontSize: highlight ? 28 : 14, fontWeight: highlight ? 800 : 600, color: highlight ? BLUE : '#111', fontFamily: mono ? 'monospace' : undefined, wordBreak: 'break-all' }}>{value}</div>
    </div>
  );
}

const s: Record<string, React.CSSProperties> = {
  page: { minHeight: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24 },
  circle: { width: 96, height: 96, borderRadius: 48, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  heading: { fontSize: 26, fontWeight: 800, marginBottom: 24 },
  card: { background: '#fff', borderRadius: 20, padding: 20, width: '100%', maxWidth: 400, marginBottom: 28, boxShadow: '0 4px 16px rgba(0,0,0,0.08)' },
  badge: { background: '#fff8e1', borderRadius: 8, padding: 10, textAlign: 'center', color: '#f57c00', fontWeight: 600, fontSize: 13, marginTop: 8 },
  btn: { background: BLUE, color: '#fff', border: 'none', borderRadius: 14, padding: '16px 48px', fontSize: 16, fontWeight: 700, cursor: 'pointer' },
};
