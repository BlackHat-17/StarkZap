/**
 * App root — sets up React Navigation stack with all screens.
 */

import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import LoginScreen from './screens/LoginScreen';
import QRScannerScreen from './screens/QRScannerScreen';
import PaymentScreen from './screens/PaymentScreen';
import ResultScreen from './screens/ResultScreen';

const Stack = createStackNavigator();

export default function App() {
  return (
    <NavigationContainer>
      <Stack.Navigator initialRouteName="Login">
        <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Home" component={QRScannerScreen} options={{ title: 'Scan to Pay' }} />
        <Stack.Screen name="Payment" component={PaymentScreen} options={{ title: 'Payment' }} />
        <Stack.Screen name="Result" component={ResultScreen} options={{ title: 'Result', headerLeft: () => null }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
