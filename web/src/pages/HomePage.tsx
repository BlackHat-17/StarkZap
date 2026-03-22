import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

const API = 'http://10.135.207.65:3000';
const BLUE = '#1a73e8';

export default function HomePage() {
  const nav = useNavigate();
  const [balance, setBalance] = useState<number | null>(null);
  const [phone, setPhone] = useState('');

  const load = useCallback(async () => {
    const token = localStorage.getItem('globepay:jwt');
    if (!token) { nav('/login'); return; }
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      const userId: string = payload.userId ?? payload.user_id;
      setPhone(payload.phone ?? '');
      const res = await fetch(`${API}/balance/${userId}`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) setBalance(Number((await res.json()).balance_inr));
    } catch {}
  }, [nav]);

  useEffect(() => { load(); }, [load]);

  return (
    <div style={s.page}>
      {/* Header */}
      <div style={s.header}>
        <div>
          <div style={{ fontSize: 13, color: '#666' }}>Welcome back 👋</div>
          <div style={{ fontSize: 17, fontWeight: 700, color: '#111' }}>{phone || 'GlobePay User'}</div>
        </div>
        <div style={s.avatar}><span style={{ color: '#fff', fontWeight: 700, fontSize: 18 }}>{phone ? phone[3] ?? 'G' : 'G'}</span></div>
      </div>

      {/* Balance card */}
      <div style={s.card}>
        <div style={{ color: 'rgba(255,255,255,0.8)', fontSize: 13 }}>Available Balance</div>
        {balance === null
          ? <div style={{ color: '#fff', marginTop: 8 }}>Loading...</div>
          : <div style={{ color: '#fff', fontSize: 36, fontWeight: 800, marginTop: 6 }}>₹{balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
        }
        <div style={{ color: 'rgba(255,255,255,0.6)', fontSize: 11, marginTop: 8 }}>Click refresh to update</div>
      </div>

      {/* Actions */}
      <div style={{ fontSize: 15, fontWeight: 700, color: '#333', marginBottom: 14 }}>Quick Actions</div>
      <div style={s.actions}>
        <ActionBtn icon="📤" label="Send" onClick={() => nav('/scanner')} />
        <ActionBtn icon="📥" label="Receive" onClick={() => nav('/wallet')} />
        <ActionBtn icon="📋" label="History" onClick={() => nav('/wallet')} />
        <ActionBtn icon="🔄" label="Refresh" onClick={load} />
      </div>

      {/* Banner */}
      <div style={s.banner} onClick={() => nav('/scanner')}>
        <span style={{ fontSize: 28 }}>📲</span>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: '#111' }}>Send Money Instantly</div>
          <div style={{ fontSize: 12, color: '#888', marginTop: 2 }}>Enter receiver ID to pay</div>
        </div>
        <span style={{ fontSize: 24, color: BLUE, fontWeight: 700 }}>›</span>
      </div>
    </div>
  );
}

function ActionBtn({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{ flex: 1, background: '#fff', border: 'none', borderRadius: 16, padding: 18, cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
      <span style={{ fontSize: 26, marginBottom: 6 }}>{icon}</span>
      <span style={{ fontSize: 13, fontWeight: 600, color: '#333' }}>{label}</span>
    </button>
  );
}

const s: Record<string, React.CSSProperties> = {
  page: { padding: 20, paddingBottom: 40 },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  avatar: { width: 42, height: 42, borderRadius: 21, background: '#1a73e8', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  card: { background: '#1a73e8', borderRadius: 20, padding: 24, marginBottom: 28, boxShadow: '0 4px 20px rgba(26,115,232,0.3)' },
  actions: { display: 'flex', gap: 12, marginBottom: 24 },
  banner: { background: '#fff', borderRadius: 16, padding: 18, display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' },
};
