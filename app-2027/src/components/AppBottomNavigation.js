import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { usePathname, useRouter } from 'expo-router';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';

const ITEMS = [
  { label: 'Início', icon: 'home-outline', path: '/home' },
  { label: 'Palpites', icon: 'soccer', path: '/palpites' },
  { label: 'Torneios', icon: 'trophy-outline', path: '/superliga' },
  { label: 'Resenha', icon: 'text-box-outline', path: '/resenha' },
  { label: 'Perfil', icon: 'account-outline', path: '/perfil' },
];

const MAIN_ROUTES = new Set(['/home', '/palpites', '/superliga', '/resta-um', '/recopa', '/libertadores', '/cinturao', '/formula-depre', '/resenha', '/perfil', '/conquistas', '/notificacoes', '/sala-trofeus']);

export default function AppBottomNavigation() {
  const pathname = usePathname();
  const router = useRouter();
  if (!MAIN_ROUTES.has(pathname)) return null;

  return <SafeAreaView edges={['bottom']} style={styles.safe}>
    <View style={styles.bar}>
      {ITEMS.map((item) => {
        const active = pathname === item.path;
        return <Pressable key={item.path} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => router.replace(item.path)} style={({ pressed }) => [styles.item, active && styles.itemActive, pressed && styles.pressed]}>
          <MaterialDesignIcons name={item.icon} color={active ? '#A8EF65' : '#A7BBD5'} size={19} />
          <Text style={[styles.label, active && styles.labelActive]}>{item.label}</Text>
        </Pressable>;
      })}
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { backgroundColor: '#091B39', borderTopWidth: 1, borderTopColor: '#203A60' },
  bar: { minHeight: 68, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingHorizontal: 7, paddingTop: 5 },
  item: { flex: 1, minHeight: 54, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 3 },
  itemActive: { backgroundColor: '#102C54' },
  label: { color: '#A7BBD5', fontSize: 9, fontWeight: '700' },
  labelActive: { color: '#B9F276', fontWeight: '900' },
  pressed: { opacity: 0.82, transform: [{ translateY: 1 }] },
});
