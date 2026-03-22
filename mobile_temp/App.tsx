import React, { useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';

import LoginScreen from './src/screens/LoginScreen';
import HomeScreen from './src/screens/HomeScreen';
import WalletScreen from './src/screens/WalletScreen';
import QRScannerScreen from './src/screens/QRScannerScreen';
import PaymentScreen from './src/screens/PaymentScreen';
import ResultScreen from './src/screens/ResultScreen';

const Stack = createStackNavigator();
const BLUE = '#1a73e8';

type TabName = 'Home' | 'Scanner' | 'Wallet';

interface TabBarProps {
  active: TabName;
  onPress: (tab: TabName) => void;
}

function TabBar({ active, onPress }: TabBarProps) {
  const tabs: { name: TabName; icon: string; label: string }[] = [
    { name: 'Home', icon: '🏠', label: 'Home' },
    { name: 'Scanner', icon: '📷', label: 'Scan' },
    { name: 'Wallet', icon: '💳', label: 'Wallet' },
  ];
  return (
    <View style={tabStyles.bar}>
      {tabs.map(t => (
        <TouchableOpacity key={t.name} style={tabStyles.tab} onPress={() => onPress(t.name)}>
          <Text style={{ fontSize: 22, opacity: active === t.name ? 1 : 0.45 }}>{t.icon}</Text>
          <Text style={[tabStyles.label, active === t.name && tabStyles.labelActive]}>{t.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const tabStyles = StyleSheet.create({
  bar: {
    flexDirection: 'row', backgroundColor: '#fff',
    borderTopWidth: 0, elevation: 12, height: 60, paddingBottom: 6,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 11, fontWeight: '600', color: '#999', marginTop: 2 },
  labelActive: { color: BLUE },
});

const TITLES: Record<TabName, string> = {
  Home: 'GlobePay',
  Scanner: 'Scan to Pay',
  Wallet: 'My Wallet',
};

function MainTabs({ navigation }: { navigation: { navigate: (s: string, p?: Record<string, unknown>) => void } }) {
  const [active, setActive] = useState<TabName>('Home');

  const nav = {
    navigate: (s: string, p?: Record<string, unknown>) => {
      if (s === 'Home' || s === 'Scanner' || s === 'Wallet') {
        setActive(s as TabName);
      } else {
        navigation.navigate(s, p);
      }
    },
  };

  return (
    <View style={{ flex: 1 }}>
      {/* Header */}
      <View style={headerStyles.header}>
        <Text style={headerStyles.title}>{TITLES[active]}</Text>
      </View>

      {/* Screen content */}
      <View style={{ flex: 1 }}>
        {active === 'Home' && <HomeScreen navigation={nav} />}
        {active === 'Scanner' && <QRScannerScreen navigation={nav} />}
        {active === 'Wallet' && <WalletScreen navigation={nav} />}
      </View>

      <TabBar active={active} onPress={setActive} />
    </View>
  );
}

const headerStyles = StyleSheet.create({
  header: {
    backgroundColor: '#fff', elevation: 2,
    paddingTop: 44, paddingBottom: 12, paddingHorizontal: 20,
  },
  title: { fontSize: 18, fontWeight: '700', color: '#111' },
});

export default function App() {
  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="Main" component={MainTabs} />
        <Stack.Screen
          name="Payment"
          component={PaymentScreen}
          options={{ headerShown: true, title: 'Send Money', headerBackTitle: 'Back' }}
        />
        <Stack.Screen
          name="Result"
          component={ResultScreen}
          options={{ headerShown: false, gestureEnabled: false }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
