import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

const API = 'http://10.135.207.65:3000';
const BLUE = '#1a73e8';

interface Tx {
  tx_id: string; sender_id: string; receiver_id: string;
  amount: string; status: string; created_at: string;
}

export default function WalletPage() {
  const nav = useNavigate();
  const [balance, setBalance] = useState<number | null>(null);
  const [txs, setTxs] = useState<Tx[]>([]);
  const [userId, setUserId] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const token = localStorage.getItem('globepay:jwt');
    if (!token) { nav('/login'); return; }
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      const uid: string = payload.userId ?? payload.user_id;
      setUserId(uid);
      const [balRes, txRes] = await Promise.all([
        fetch(`${API}/balance/${uid}`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API}/transactions/${uid}`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (balRes.ok) setBalance(Number((await balRes.json()).balance_inr));
      if (txRes.ok) setTxs((await txRes.json()).transactions ?? []);
    } catch {}
    setLoading(false);
  }, [nav]);

  useEffect(() => { load(); }, [load]);

  return (
    <div style={s.page}>
      <div style={s.card}>
        <div style={{ color: 'rgba(255,255,255,0.8)', fontSize: 13 }}>My Wallet</div>
        {balance === null
          ? <div style={{ color: '#fff', marginTop: 8 }}>Loading...</div>
          : <div style={{ color: '#fff', fontSize: 36, fontWeight: 800, marginTop: 6 }}>₹{balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
        }
        <div style={{ color: 'rgba(255,255,255,0.6)', fontSize: 11, marginTop: 8, wordBreak: 'break-all' }}>ID: {userId}</div>
      </div>

      <div style={{ display: 'flex', gap: 10, marginBottom: 24 }}>
        <button style={s.btn} onClick={() => nav('/scanner')}>📤 Send Money</button>
        <button style={{ ...s.btn, background: '#f0f4ff', color: BLUE }} onClick={load}>🔄 Refresh</button>
      </div>

      <div style={{ fontSize: 15, fontWeight: 700, color: '#333', marginBottom: 12 }}>Transaction History</div>
      {loading
        ? <div style={{ textAlign: 'center', color: '#aaa', marginTop: 32 }}>Loading...</div>
        : txs.length === 0
          ? <div style={{ textAlign: 'center', color: '#aaa', marginTop: 32 }}>No transactions yet</div>
          : txs.map(tx => <TxRow key={tx.tx_id} tx={tx} userId={userId} />)
      }
    </div>
  );
}

function TxRow({ tx, userId }: { tx: Tx; userId: string }) {
  const sent = tx.sender_id === userId;
  const date = new Date(tx.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  return (
    <div style={{ display: 'flex', alignItems: 'center', background: '#fff', borderRadius: 14, padding: 14, marginBottom: 10, boxShadow: '0 1px 4px rgba(0,0,0,0.06)', gap: 12 }}>
      <div style={{ width: 44, height: 44, borderRadius: 22, background: sent ? '#fff0f0' : '#f0fff4', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20 }}>
        {sent ? '📤' : '📥'}
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: '#111' }}>{sent ? 'Sent' : 'Received'}</div>
        <div style={{ fontSize: 12, color: '#888', marginTop: 2 }}>{date} · {tx.status}</div>
      </div>
      <div style={{ fontSize: 15, fontWeight: 700, color: sent ? '#d32f2f' : '#2e7d32' }}>
        {sent ? '-' : '+'}₹{Number(tx.amount).toLocaleString('en-IN')}
      </div>
    </div>
  );
}

const s: Record<string, React.CSSProperties> = {
  page: { padding: 20, paddingBottom: 40 },
  card: { background: '#1a73e8', borderRadius: 20, padding: 24, marginBottom: 16, boxShadow: '0 4px 20px rgba(26,115,232,0.3)' },
  btn: { flex: 1, background: '#fff', border: 'none', borderRadius: 14, padding: 14, fontSize: 15, fontWeight: 700, color: '#1a73e8', cursor: 'pointer', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' },
};
