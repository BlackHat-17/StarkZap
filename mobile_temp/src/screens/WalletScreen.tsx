import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView,
  ActivityIndicator, RefreshControl, TouchableOpacity,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const API_BASE = 'http://10.135.207.65:3000';

interface TxEntry {
  tx_id: string;
  sender_id: string;
  receiver_id: string;
  amount: string;
  status: string;
  created_at: string;
  type: 'sent' | 'received';
}

interface Props {
  navigation: { navigate: (s: string, p?: Record<string, unknown>) => void };
}

export default function WalletScreen({ navigation }: Props) {
  const [balance, setBalance] = useState<number | null>(null);
  const [txs, setTxs] = useState<TxEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [userId, setUserId] = useState('');

  const load = useCallback(async () => {
    try {
      const token = await AsyncStorage.getItem('globepay:jwt');
      if (!token) return;
      const payload = JSON.parse(atob(token.split('.')[1]));
      const uid: string = payload.userId ?? payload.user_id;
      setUserId(uid);

      const [balRes, txRes] = await Promise.all([
        fetch(`${API_BASE}/balance/${uid}`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_BASE}/transactions/${uid}`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);

      if (balRes.ok) setBalance(Number((await balRes.json()).balance_inr));

      if (txRes.ok) {
        const data = await txRes.json();
        const entries: TxEntry[] = (data.transactions ?? []).map((t: TxEntry) => ({
          ...t,
          type: t.sender_id === uid ? 'sent' : 'received',
        }));
        setTxs(entries);
      }
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      {/* Balance card */}
      <View style={styles.card}>
        <Text style={styles.cardLabel}>My Wallet</Text>
        {balance === null
          ? <ActivityIndicator color="#fff" style={{ marginTop: 8 }} />
          : <Text style={styles.cardBalance}>₹{balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</Text>
        }
        <Text style={styles.cardId} numberOfLines={1}>ID: {userId}</Text>
      </View>

      {/* Send button */}
      <TouchableOpacity style={styles.sendBtn} onPress={() => navigation.navigate('Scanner')}>
        <Text style={styles.sendBtnText}>📤  Send Money</Text>
      </TouchableOpacity>

      {/* Transactions */}
      <Text style={styles.sectionTitle}>Transaction History</Text>
      {loading
        ? <ActivityIndicator color="#1a73e8" style={{ marginTop: 24 }} />
        : txs.length === 0
          ? <Text style={styles.empty}>No transactions yet</Text>
          : txs.map(tx => <TxRow key={tx.tx_id} tx={tx} />)
      }
    </ScrollView>
  );
}

function TxRow({ tx }: { tx: TxEntry }) {
  const sent = tx.type === 'sent';
  const date = new Date(tx.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  return (
    <View style={styles.txRow}>
      <View style={[styles.txIcon, { backgroundColor: sent ? '#fff0f0' : '#f0fff4' }]}>
        <Text style={{ fontSize: 20 }}>{sent ? '📤' : '📥'}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.txTitle}>{sent ? 'Sent' : 'Received'}</Text>
        <Text style={styles.txDate}>{date} · {tx.status}</Text>
      </View>
      <Text style={[styles.txAmount, { color: sent ? '#d32f2f' : '#2e7d32' }]}>
        {sent ? '-' : '+'}₹{Number(tx.amount).toLocaleString('en-IN')}
      </Text>
    </View>
  );
}

const BLUE = '#1a73e8';
const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#f0f4ff' },
  container: { padding: 20, paddingBottom: 40 },
  card: { backgroundColor: BLUE, borderRadius: 20, padding: 24, marginBottom: 16, elevation: 6 },
  cardLabel: { color: 'rgba(255,255,255,0.8)', fontSize: 13 },
  cardBalance: { color: '#fff', fontSize: 36, fontWeight: '800', marginTop: 6 },
  cardId: { color: 'rgba(255,255,255,0.6)', fontSize: 11, marginTop: 8 },
  sendBtn: { backgroundColor: '#fff', borderRadius: 14, padding: 16, alignItems: 'center', marginBottom: 24, elevation: 2 },
  sendBtnText: { color: BLUE, fontWeight: '700', fontSize: 16 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#333', marginBottom: 12 },
  empty: { textAlign: 'center', color: '#aaa', marginTop: 32, fontSize: 14 },
  txRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 14, padding: 14, marginBottom: 10, elevation: 1, gap: 12 },
  txIcon: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  txTitle: { fontSize: 14, fontWeight: '600', color: '#111' },
  txDate: { fontSize: 12, color: '#888', marginTop: 2 },
  txAmount: { fontSize: 15, fontWeight: '700' },
});
