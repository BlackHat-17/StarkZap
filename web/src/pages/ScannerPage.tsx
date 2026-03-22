import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';

export default function ScannerPage() {
  const nav = useNavigate();
  const [input, setInput] = useState('');
  const [error, setError] = useState('');

  function handleGo() {
    setError('');
    const raw = input.trim();
    if (!raw) { setError('Enter a receiver ID or JSON payload.'); return; }
    try {
      const p = JSON.parse(raw);
      if (typeof p.receiver_id === 'string') {
        nav('/payment', { state: { receiver_id: p.receiver_id, amount: p.amount } });
        return;
      }
    } catch {}
    nav('/payment', { state: { receiver_id: raw } });
  }

  return (
    <div style={s.page}>
      <div style={s.frame}>
        {/* Corner brackets */}
        {(['tl','tr','bl','br'] as const).map(c => <div key={c} style={{ ...s.corner, ...s[c] }} />)}
        <div style={s.scanLine} />
      </div>
      <div style={{ color: 'rgba(255,255,255,0.8)', fontSize: 14, textAlign: 'center', marginBottom: 24 }}>
        Camera scanning not available in browser — use manual input below
      </div>
      <div style={s.inputArea}>
        <textarea
          style={s.textarea}
          placeholder={'Receiver user ID\nor {"receiver_id":"...","amount":500}'}
          value={input}
          onChange={e => setInput(e.target.value)}
          rows={3}
        />
        {error && <div style={{ color: '#ff6b6b', marginBottom: 8, fontSize: 13 }}>{error}</div>}
        <button style={s.btn} onClick={handleGo} disabled={!input.trim()}>Go →</button>
      </div>
    </div>
  );
}

const s: Record<string, React.CSSProperties> = {
  page: { flex: 1, background: '#111', minHeight: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '40px 24px 24px' },
  frame: { width: 220, height: 220, position: 'relative', marginBottom: 32 },
  corner: { position: 'absolute', width: 28, height: 28, borderColor: '#fff', borderStyle: 'solid', borderWidth: 3 },
  tl: { top: 0, left: 0, borderRightWidth: 0, borderBottomWidth: 0, borderTopLeftRadius: 6 },
  tr: { top: 0, right: 0, borderLeftWidth: 0, borderBottomWidth: 0, borderTopRightRadius: 6 },
  bl: { bottom: 0, left: 0, borderRightWidth: 0, borderTopWidth: 0, borderBottomLeftRadius: 6 },
  br: { bottom: 0, right: 0, borderLeftWidth: 0, borderTopWidth: 0, borderBottomRightRadius: 6 },
  scanLine: { position: 'absolute', top: '50%', left: 8, right: 8, height: 2, background: '#1a73e8', opacity: 0.8 },
  inputArea: { width: '100%', maxWidth: 400, display: 'flex', flexDirection: 'column', gap: 10 },
  textarea: { background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)', borderRadius: 12, padding: 14, color: '#fff', fontSize: 13, resize: 'none', outline: 'none' },
  btn: { background: '#1a73e8', color: '#fff', border: 'none', borderRadius: 12, padding: 14, fontSize: 15, fontWeight: 700, cursor: 'pointer' },
};
