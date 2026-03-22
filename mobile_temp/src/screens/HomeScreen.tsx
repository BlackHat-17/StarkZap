import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  ScrollView, ActivityIndicator, RefreshControl,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const API_BASE = 'http://10.135.207.65:3000';

interface Props {
  navigation: { navigate: (s: string, p?: Record<string, unknown>) => void };
}

export default function HomeScreen({ navigation }: Props) {
  const [balance, setBalance] = useState<number | null>(null);
  const [phone, setPhone] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const token = await AsyncStorage.getItem('globepay:jwt');
      if (!token) return;
      const payload = JSON.parse(atob(token.split('.')[1]));
      const userId: string = payload.userId ?? payload.user_id;
      setPhone(payload.phone ?? '');
      const res = await fetch(`${API_BASE}/balance/${userId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setBalance(Number(data.balance_inr));
      }
    } catch {}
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
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#fff" />}
    >
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>Welcome back 👋</Text>
          <Text style={styles.phone}>{phone || 'GlobePay User'}</Text>
        </View>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{phone ? phone[3] ?? 'G' : 'G'}</Text>
        </View>
      </View>

      {/* Balance card */}
      <View style={styles.card}>
        <Text style={styles.cardLabel}>Available Balance</Text>
        {balance === null
          ? <ActivityIndicator color="#fff" style={{ marginTop: 8 }} />
          : <Text style={styles.cardBalance}>₹{balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</Text>
        }
        <Text style={styles.cardSub}>Pull down to refresh</Text>
      </View>

      {/* Quick actions */}
      <Text style={styles.sectionTitle}>Quick Actions</Text>
      <View style={styles.actions}>
        <Action icon="📤" label="Send" onPress={() => navigation.navigate('Scanner')} />
        <Action icon="📥" label="Receive" onPress={() => navigation.navigate('Wallet')} />
        <Action icon="📋" label="History" onPress={() => navigation.navigate('Wallet')} />
      </View>

      {/* Send money banner */}
      <TouchableOpacity style={styles.banner} onPress={() => navigation.navigate('Scanner')}>
        <Text style={styles.bannerIcon}>📲</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.bannerTitle}>Send Money Instantly</Text>
          <Text style={styles.bannerSub}>Scan QR or enter receiver ID</Text>
        </View>
        <Text style={styles.bannerArrow}>›</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

function Action({ icon, label, onPress }: { icon: string; label: string; onPress: () => void }) {
  return (
    <TouchableOpacity style={styles.action} onPress={onPress}>
      <Text style={styles.actionIcon}>{icon}</Text>
      <Text style={styles.actionLabel}>{label}</Text>
    </TouchableOpacity>
  );
}

const BLUE = '#1a73e8';
const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#f0f4ff' },
  container: { padding: 20, paddingBottom: 40 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  greeting: { fontSize: 13, color: '#666' },
  phone: { fontSize: 17, fontWeight: '700', color: '#111' },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: BLUE, justifyContent: 'center', alignItems: 'center' },
  avatarText: { color: '#fff', fontWeight: '700', fontSize: 18 },
  card: { backgroundColor: BLUE, borderRadius: 20, padding: 24, marginBottom: 28, elevation: 6 },
  cardLabel: { color: 'rgba(255,255,255,0.8)', fontSize: 13 },
  cardBalance: { color: '#fff', fontSize: 36, fontWeight: '800', marginTop: 6 },
  cardSub: { color: 'rgba(255,255,255,0.6)', fontSize: 11, marginTop: 8 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#333', marginBottom: 14 },
  actions: { flexDirection: 'row', gap: 12, marginBottom: 24 },
  action: { flex: 1, backgroundColor: '#fff', borderRadius: 16, padding: 18, alignItems: 'center', elevation: 2 },
  actionIcon: { fontSize: 26, marginBottom: 6 },
  actionLabel: { fontSize: 13, fontWeight: '600', color: '#333' },
  banner: { backgroundColor: '#fff', borderRadius: 16, padding: 18, flexDirection: 'row', alignItems: 'center', elevation: 2, gap: 12 },
  bannerIcon: { fontSize: 28 },
  bannerTitle: { fontSize: 15, fontWeight: '700', color: '#111' },
  bannerSub: { fontSize: 12, color: '#888', marginTop: 2 },
  bannerArrow: { fontSize: 24, color: BLUE, fontWeight: '700' },
});
