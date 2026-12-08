import { ImageBackground, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';

const ADMBALL_IMAGE = require('../../assets/brand/admball-live-match.png');

export default function MinigamesScreen() {
  const router = useRouter();

  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Voltar para a home"
            onPress={() => router.back()}
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          >
            <MaterialDesignIcons name="arrow-left" size={21} color="#EAF2FC" />
          </Pressable>
          <Text style={styles.headerTitle}>Minijogos</Text>
          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.intro}>
          <Text accessibilityRole="header" style={styles.title}>Partiu jogar?</Text>
          <Text style={styles.subtitle}>Escolhe uma partida rápida e chama a turma.</Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Abrir ADMBall, futebol multiplayer em tempo real"
          accessibilityHint="Abre as salas e partidas do ADMBall"
          onPress={() => router.push('/admball')}
          style={({ pressed }) => [styles.gameCard, pressed && styles.cardPressed]}
        >
          <ImageBackground source={ADMBALL_IMAGE} resizeMode="cover" style={styles.cardImage} imageStyle={styles.cardImageShape}>
            <LinearGradient
              colors={['rgba(4,14,33,0.02)', 'rgba(4,14,33,0.28)', 'rgba(4,14,33,0.94)']}
              locations={[0, 0.42, 1]}
              style={StyleSheet.absoluteFill}
            />
            <View style={styles.onlineTag}>
              <View style={styles.onlineDot} />
              <Text style={styles.onlineText}>MULTIPLAYER EM TEMPO REAL</Text>
            </View>
            <View style={styles.cardCopy}>
              <Text style={styles.gameName}>ADMBall</Text>
              <Text style={styles.gameDescription}>Futebol de salão, rivalidade saudável e tempo pra cornetar.</Text>
              <View style={styles.cardActionRow}>
                <Text style={styles.gameAvailability}>Salas e partidas</Text>
                <View style={styles.playAction}>
                  <Text style={styles.playActionText}>Entrar no jogo</Text>
                  <MaterialDesignIcons name="arrow-right" size={17} color="#102340" />
                </View>
              </View>
            </View>
          </ImageBackground>
        </Pressable>

        <View style={styles.detailRow}>
          <View style={styles.detailIcon}>
            <MaterialDesignIcons name="timer-outline" size={19} color="#D6F1AF" />
          </View>
          <View style={styles.detailCopy}>
            <Text style={styles.detailTitle}>Partidas curtas</Text>
            <Text style={styles.detailSubtitle}>De 2 a 5 minutos, de acordo com o tamanho do time.</Text>
          </View>
        </View>

        <Text style={styles.comingSoon}>Mais jogos entram em campo em breve.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#071735' },
  content: { paddingHorizontal: 18, paddingBottom: 32 },
  header: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backButton: { width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#10294A', borderWidth: 1, borderColor: '#2D4B6D' },
  headerTitle: { color: '#ECF3FC', fontSize: 16, fontWeight: '800' },
  headerSpacer: { width: 44, height: 44 },
  intro: { marginTop: 27, marginBottom: 20 },
  title: { color: '#F7FAFF', fontSize: 29, lineHeight: 35, fontWeight: '900', letterSpacing: -0.5 },
  subtitle: { color: '#B7C9DC', fontSize: 13, lineHeight: 19, marginTop: 6 },
  gameCard: { height: 332, borderRadius: 16, overflow: 'hidden', backgroundColor: '#12345A', borderWidth: 1, borderColor: '#385A7D', elevation: 5, shadowColor: '#000', shadowOpacity: .3, shadowRadius: 10, shadowOffset: { width: 0, height: 5 } },
  cardPressed: { transform: [{ scale: .99 }], opacity: .94 },
  cardImage: { flex: 1, justifyContent: 'space-between' },
  cardImageShape: { borderRadius: 15 },
  onlineTag: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7, margin: 14, paddingHorizontal: 10, minHeight: 30, borderRadius: 9, backgroundColor: 'rgba(5,20,39,.82)', borderWidth: 1, borderColor: 'rgba(216,235,255,.32)' },
  onlineDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#A9EF6B' },
  onlineText: { color: '#F0F6FF', fontSize: 9, fontWeight: '900', letterSpacing: .45 },
  cardCopy: { padding: 17 },
  gameName: { color: '#FFFFFF', fontSize: 31, lineHeight: 36, fontWeight: '900', letterSpacing: -0.65 },
  gameDescription: { maxWidth: 300, color: '#E3ECF7', fontSize: 12, lineHeight: 17, marginTop: 3 },
  cardActionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 15 },
  gameAvailability: { color: '#DAE5F2', fontSize: 10, fontWeight: '700' },
  playAction: { minHeight: 43, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 13, borderRadius: 11, backgroundColor: '#B8F276' },
  playActionText: { color: '#102340', fontSize: 11, fontWeight: '900' },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 18, paddingHorizontal: 2 },
  detailIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#103B3A', borderWidth: 1, borderColor: '#3D7258' },
  detailCopy: { flex: 1 },
  detailTitle: { color: '#ECF3FC', fontSize: 12, fontWeight: '800' },
  detailSubtitle: { color: '#A9BCD1', fontSize: 10, lineHeight: 15, marginTop: 3 },
  comingSoon: { color: '#8FA8C3', fontSize: 10, textAlign: 'center', marginTop: 25 },
  pressed: { opacity: .75 },
});
