import { Stack } from 'expo-router';
import { View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import AppBottomNavigation from '../components/AppBottomNavigation';

export default function RootLayout() {
  return (
    <>
      <StatusBar style="light" />
      <View style={{ flex: 1, backgroundColor: '#06142F' }}>
        <Stack screenOptions={{ headerShown: false, animation: 'fade' }} />
        <AppBottomNavigation />
      </View>
    </>
  );
}
