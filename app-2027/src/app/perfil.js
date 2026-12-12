import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { auth, onAuthStateChanged, signOut } from '../services/firebaseAuth';
import { database, onValue, ref } from '../services/firebaseDatabase';
import { FormulaCarBadge, PlayerAvatar, PlayerCrest, makeTeamInitials } from '../components/IdentityArt';
import { normalizeAvatarConfig } from '../components/avatar-engine/config';
import { unregisterAdmballPush } from '../services/admballPush';

const STADIUM = require('../../assets/brand/stadium-night.jpg');
const PROFILE_FIELDS = ['name', 'customTeamName', 'favoriteTeam', 'team', 'teamId', 'formulaDepreTeamId', 'shieldConfig', 'avatarConfig', 'useCustomShield', 'customShield'];

export default function PlayerProfileScreen() {
  const router = useRouter();
  const [uid, setUid] = useState(null);
  const [profile, setProfile] = useState({});
  const [formulaTeams, setFormulaTeams] = useState({});
  const [favoriteTeamImage, setFavoriteTeamImage] = useState({ teamId: '', image: null });
  const [loading, setLoading] = useState(true);
  const loadedFields = useRef(new Set());

  useEffect(() => onAuthStateChanged(auth, (user) => {
    if (!user) { router.replace('/entrar'); return; }
    setLoading(true);
    setUid(user.uid);
  }), [router]);

  useEffect(() => {
    if (!uid) return undefined;
    loadedFields.current = new Set();
    const stops = PROFILE_FIELDS.map((field) => onValue(ref(database, `users/${uid}/${field}`), (snapshot) => {
      setProfile((current) => ({ ...current, [field]: snapshot.val() }));
      loadedFields.current.add(field);
      if (loadedFields.current.size === PROFILE_FIELDS.length) setLoading(false);
    }, () => setLoading(false)));
    stops.push(onValue(ref(database, 'tournaments/formulaDepre/2027/teams'), (snapshot) => setFormulaTeams(snapshot.val() || {}), () => {}));
    return () => stops.forEach((stop) => stop());
  }, [uid]);

  const formulaTeam = useMemo(() => {
    const catalog = Array.isArray(formulaTeams) ? formulaTeams : Object.entries(formulaTeams).map(([id, item]) => ({ id, ...item }));
    return catalog.find((item) => item?.id === profile.formulaDepreTeamId) || null;
  }, [formulaTeams, profile.formulaDepreTeamId]);
  const favoriteTeamId = typeof profile.teamId === 'string' ? profile.teamId : typeof profile.team === 'string' ? profile.team : profile.teamId?.id || profile.team?.id || '';
  useEffect(() => {
    if (!favoriteTeamId) return undefined;
    return onValue(ref(database, `teams/${favoriteTeamId}/image`), (snapshot) => setFavoriteTeamImage({ teamId: favoriteTeamId, image: snapshot.val() || null }), () => setFavoriteTeamImage({ teamId: favoriteTeamId, image: null }));
  }, [favoriteTeamId]);
  const name = profile.name || auth.currentUser?.displayName || 'Jogador';
  const clubName = profile.customTeamName || 'Time sem nome';
  const favoriteTeam = typeof profile.favoriteTeam === 'object' ? profile.favoriteTeam?.name : profile.favoriteTeam;
  const favoriteClub = favoriteTeam || (typeof profile.team === 'object' ? profile.team?.name : profile.team) || 'Ainda não escolhido';
  const favoriteClubImage = (typeof profile.favoriteTeam === 'object' && profile.favoriteTeam?.logo) || (typeof profile.team === 'object' && (profile.team?.image || profile.team?.logo)) || (favoriteTeamImage.teamId === favoriteTeamId ? favoriteTeamImage.image : null);
  const avatarConfig = profile.avatarConfig ? normalizeAvatarConfig(profile.avatarConfig) : null;
  const initials = makeTeamInitials(clubName);

  function openEditor(edit) {
    router.push({ pathname: '/configurar-perfil', params: { edit } });
  }

  function confirmSignOut() {
    Alert.alert('Sair da conta?', 'Você poderá entrar novamente com seu e-mail.', [
      { text: 'Continuar no perfil', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: async () => {
        try {
          await unregisterAdmballPush(auth.currentUser).catch(() => {});
          await signOut(auth);
          router.replace('/entrar');
        } catch { Alert.alert('Não foi possível sair', 'Tente novamente em instantes.'); }
      } },
    ]);
  }

  return <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
    <Image source={STADIUM} resizeMode="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
    <LinearGradient colors={['rgba(3,12,33,.74)', 'rgba(4,17,46,.94)', '#06142F']} locations={[0, .38, 1]} style={StyleSheet.absoluteFill} />
    <View style={s.topbar}>
      <Pressable accessibilityRole="button" accessibilityLabel="Voltar para a Home" onPress={() => router.back()} style={s.back}><MaterialDesignIcons name="arrow-left" size={21} color="#EFF6FF" /></Pressable>
      <Text style={s.screenTitle}>Meu perfil</Text>
      <View style={s.seasonChip}><MaterialDesignIcons name="shield-star-outline" size={14} color="#F3D16C" /><Text style={s.seasonText}>2027</Text></View>
    </View>
    {loading ? <View style={s.loading}><ActivityIndicator color="#B9F276" size="large" /><Text style={s.loadingText}>Carregando sua ficha…</Text></View> : <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
      <View style={s.playerCard}>
        <View style={s.frameCornerTL} /><View style={s.frameCornerTR} /><View style={s.frameCornerBL} /><View style={s.frameCornerBR} />
        <View style={s.playerCardHead}><View style={s.playerCardBadge}><MaterialDesignIcons name="soccer" size={13} color="#0B2342" /><Text style={s.playerCardBadgeText}>FICHA DO ELENCO</Text></View><Text style={s.playerCardSeason}>TEMPORADA 2027</Text></View>
        <View style={s.heroContent}>
          <View style={s.avatarFrame}>
            <View style={s.avatarField} />
            {avatarConfig ? <PlayerAvatar config={avatarConfig} crestConfig={profile.shieldConfig} initials={initials} size={170} style={s.avatar} /> : <View style={s.emptyAvatar}><MaterialDesignIcons name="account-star-outline" size={56} color="#B9F276" /></View>}
            <View style={s.playerNumber}><Text style={s.playerNumberText}>{String(name.trim().split(/\s+/)[0] || 'BD').slice(0, 2).toUpperCase()}</Text></View>
          </View>
          <View style={s.heroInfo}>
            <Text style={s.playerName} numberOfLines={2}>{name}</Text>
            <View style={s.rankLine}><View style={s.rankDot} /><Text style={s.rankText}>JOGADOR DA TURMA</Text></View>
            <View style={s.miniTeamLine}>
              <View style={s.miniCrest}>
                {profile.shieldConfig ? <PlayerCrest config={profile.shieldConfig} initials={initials} size={43} /> : profile.customShield ? <Image source={{ uri: profile.customShield }} style={s.clubLogo} resizeMode="contain" /> : <MaterialDesignIcons name="shield-outline" size={27} color="#B9F276" />}
              </View>
              <View style={{ flex: 1 }}><Text style={s.microLabel}>SEU TIME</Text><Text numberOfLines={2} style={s.teamName}>{clubName}</Text></View>
            </View>
            {formulaTeam && <View style={s.formulaBadge}><FormulaCarBadge color={formulaTeam.color || '#A6F16A'} size={64} /><View style={{ flex: 1 }}><Text style={s.microLabel}>ESCUDERIA</Text><Text numberOfLines={2} style={s.formulaName}>{formulaTeam.name}</Text></View></View>}
          </View>
        </View>
        <View style={s.playerCardFoot}><MaterialDesignIcons name="star-four-points" size={13} color="#F3D16C" /><Text style={s.playerCardFootText}>SUA IDENTIDADE NA DISPUTA</Text><MaterialDesignIcons name="star-four-points" size={13} color="#F3D16C" /></View>
      </View>

      <View style={s.sectionHeading}><Text style={s.sectionTitle}>SUA FICHA</Text><View style={s.sectionRule} /></View>
      <View style={s.statsFrame}>
        <ProfileField icon="account-outline" label="JOGADOR" value={name} />
        <ProfileField icon="shield-outline" imageUri={favoriteClubImage} label="TIME DO CORAÇÃO" value={favoriteClub} />
        <ProfileField icon="flag-checkered" imageUri={formulaTeam?.image || formulaTeam?.photo || formulaTeam?.photoUrl || formulaTeam?.logo} imageColor={formulaTeam?.color} label="ESCUDERIA" value={formulaTeam?.name || 'Não definida'} last />
      </View>

      <View style={s.sectionHeading}><Text style={s.sectionTitle}>PERSONALIZAR</Text><View style={s.sectionRule} /></View>
      <View style={s.editActions}>
        <ActionButton icon="account-edit-outline" title="Dados pessoais" detail="Nome, nascimento e chave Pix" accent onPress={() => openEditor('personal')} />
        <ActionButton icon="face-man-shimmer-outline" title="Avatar e uniforme" detail="Rosto, cabelo e manto" accent onPress={() => openEditor('avatar')} />
        <ActionButton icon="shield-edit-outline" title="Escudo do time" detail="Formato, cores e símbolo" onPress={() => openEditor('shield')} />
      </View>

      <Pressable accessibilityRole="button" onPress={() => router.push('/conquistas')} style={({ pressed }) => [s.trophiesButton, pressed && s.pressed]}>
        <View style={s.trophySeal}><MaterialDesignIcons name="trophy-award" size={23} color="#F4D77D" /></View>
        <View style={{ flex: 1 }}><Text style={s.trophiesTitle}>Conquistas e troféus</Text><Text style={s.trophiesDetail}>Veja as marcas que você deixou na temporada</Text></View>
        <MaterialDesignIcons name="chevron-right" size={23} color="#F4D77D" />
      </Pressable>
      <View style={s.bottomNote}><MaterialDesignIcons name="check-decagram-outline" size={13} color="#82C9A2" /><Text style={s.bottomNoteText}>Sua identidade é salva no perfil e acompanha você nas competições.</Text></View>
      <Pressable accessibilityRole="button" onPress={confirmSignOut} style={s.signOut}><MaterialDesignIcons name="logout" size={17} color="#EAA69B" /><Text style={s.signOutText}>Sair da conta</Text></Pressable>
    </ScrollView>}
  </SafeAreaView>;
}

function ProfileField({ icon, imageUri, imageColor, label, value, last }) {
  return <View style={[s.fieldRow, last && s.fieldRowLast]}>
    <View style={[s.fieldIcon, imageColor && { borderColor: imageColor }]}>{imageUri ? <Image source={{ uri: imageUri }} style={s.fieldImage} resizeMode="contain" /> : <MaterialDesignIcons name={icon} size={17} color={imageColor || '#B9F276'} />}</View>
    <View style={{ flex: 1 }}><Text style={s.fieldLabel}>{label}</Text><Text style={s.fieldValue} numberOfLines={2}>{value}</Text></View>
    <MaterialDesignIcons name="check-circle-outline" size={15} color="#5C9E79" />
  </View>;
}

function ActionButton({ icon, title, detail, accent, onPress }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.actionButton, accent && s.actionButtonAccent, pressed && s.pressed]}>
    <View style={[s.actionIcon, accent && s.actionIconAccent]}><MaterialDesignIcons name={icon} size={21} color={accent ? '#092447' : '#C8D9EA'} /></View>
    <View style={{ flex: 1 }}><Text style={[s.actionTitle, accent && s.actionTitleAccent]}>{title}</Text><Text style={[s.actionDetail, accent && s.actionDetailAccent]}>{detail}</Text></View>
    <MaterialDesignIcons name="chevron-right" size={20} color={accent ? '#092447' : '#AFC5DD'} />
  </Pressable>;
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#06142F' }, topbar: { minHeight: 58, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(147,180,215,.22)' },
  back: { width: 40, height: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#102A4C', borderWidth: 1, borderColor: '#375474' }, screenTitle: { flex: 1, color: '#F2F7FC', fontSize: 18, fontWeight: '900' }, seasonChip: { minHeight: 30, paddingHorizontal: 9, flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 8, borderWidth: 1, borderColor: '#816B36', backgroundColor: '#2D2D2A' }, seasonText: { color: '#F3D16C', fontSize: 9, fontWeight: '900', letterSpacing: .7 },
  content: { padding: 15, gap: 13, paddingBottom: 32 }, loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 9 }, loadingText: { color: '#AFC5DD', fontSize: 11 },
  playerCard: { padding: 13, borderRadius: 16, borderWidth: 1, borderColor: '#9A8047', borderBottomWidth: 4, borderBottomColor: '#4C3C20', backgroundColor: '#0A2140', overflow: 'hidden' }, frameCornerTL: { position: 'absolute', top: 0, left: 0, width: 18, height: 18, borderTopWidth: 3, borderLeftWidth: 3, borderColor: '#F3D16C' }, frameCornerTR: { position: 'absolute', top: 0, right: 0, width: 18, height: 18, borderTopWidth: 3, borderRightWidth: 3, borderColor: '#F3D16C' }, frameCornerBL: { position: 'absolute', bottom: 0, left: 0, width: 18, height: 18, borderBottomWidth: 3, borderLeftWidth: 3, borderColor: '#F3D16C' }, frameCornerBR: { position: 'absolute', bottom: 0, right: 0, width: 18, height: 18, borderBottomWidth: 3, borderRightWidth: 3, borderColor: '#F3D16C' },
  playerCardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }, playerCardBadge: { minHeight: 25, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, borderRadius: 6, backgroundColor: '#B9F276' }, playerCardBadgeText: { color: '#0A2342', fontSize: 8, fontWeight: '900', letterSpacing: .6 }, playerCardSeason: { color: '#D7C18A', fontSize: 7, fontWeight: '900', letterSpacing: 1 }, heroContent: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  avatarFrame: { width: 142, height: 190, borderRadius: 10, borderWidth: 1, borderColor: '#536F88', backgroundColor: '#0D3154', overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end' }, avatarField: { position: 'absolute', bottom: 0, width: '100%', height: 30, backgroundColor: '#1D714F', borderTopWidth: 1, borderColor: '#63A875' }, avatar: { position: 'absolute', width: 170, height: 170, bottom: 5 }, emptyAvatar: { flex: 1, alignItems: 'center', justifyContent: 'center' }, playerNumber: { position: 'absolute', left: 6, top: 6, minWidth: 26, height: 26, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', borderRadius: 7, borderWidth: 1, borderColor: '#E1C66E', backgroundColor: '#233954' }, playerNumberText: { color: '#F5DE94', fontSize: 9, fontWeight: '900' }, heroInfo: { flex: 1, minWidth: 0, justifyContent: 'center', gap: 10 }, playerName: { color: '#F6F8FA', fontSize: 20, lineHeight: 24, fontWeight: '900' }, rankLine: { flexDirection: 'row', alignItems: 'center', gap: 6 }, rankDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#B9F276' }, rankText: { color: '#B9F276', fontSize: 7, fontWeight: '900', letterSpacing: .8 }, miniTeamLine: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingTop: 8, borderTopWidth: 1, borderTopColor: 'rgba(154,180,208,.2)' }, miniCrest: { width: 47, height: 49, alignItems: 'center', justifyContent: 'center' }, clubLogo: { width: 38, height: 38 }, microLabel: { color: '#9DB3C9', fontSize: 7, fontWeight: '900', letterSpacing: .8 }, teamName: { color: '#E8F0F7', fontSize: 11, lineHeight: 15, fontWeight: '800', marginTop: 2 }, formulaBadge: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 2, marginLeft: -4 }, formulaName: { color: '#F3D16C', fontSize: 10, lineHeight: 14, fontWeight: '900', marginTop: 2 }, playerCardFoot: { minHeight: 27, marginTop: 10, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: 'rgba(154,180,208,.2)' }, playerCardFootText: { color: '#AFC5DD', fontSize: 7, fontWeight: '900', letterSpacing: 1 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 5 }, sectionTitle: { color: '#F0F5FA', fontSize: 11, fontWeight: '900', letterSpacing: 1 }, sectionRule: { flex: 1, height: 1, backgroundColor: 'rgba(151,179,207,.27)' }, statsFrame: { paddingHorizontal: 11, borderRadius: 12, borderWidth: 1, borderColor: '#35516D', borderBottomWidth: 3, borderBottomColor: '#102A46', backgroundColor: 'rgba(10,33,64,.94)' }, fieldRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 9, borderBottomWidth: 1, borderBottomColor: 'rgba(151,179,207,.17)' }, fieldRowLast: { borderBottomWidth: 0 }, fieldIcon: { width: 31, height: 31, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: '#173854', borderWidth: 1, borderColor: '#44647E', overflow: 'hidden' }, fieldImage: { width: 23, height: 23 }, fieldLabel: { color: '#9FB5CB', fontSize: 7, fontWeight: '900', letterSpacing: .8 }, fieldValue: { color: '#F0F5FA', fontSize: 11, fontWeight: '800', marginTop: 2 },
  editActions: { gap: 8 }, actionButton: { minHeight: 63, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 11, borderWidth: 1, borderColor: '#48617A', borderBottomWidth: 3, borderBottomColor: '#0B2038', backgroundColor: '#132D4C' }, actionButtonAccent: { borderColor: '#A4D77C', borderBottomColor: '#518044', backgroundColor: '#B9F276' }, actionIcon: { width: 37, height: 37, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: '#25415F' }, actionIconAccent: { backgroundColor: '#D5F7B0' }, actionTitle: { color: '#F3F7FB', fontSize: 11, fontWeight: '900' }, actionTitleAccent: { color: '#12351F' }, actionDetail: { color: '#B8C8D8', fontSize: 9, marginTop: 3 }, actionDetailAccent: { color: '#31583A' }, trophiesButton: { minHeight: 72, padding: 11, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, borderWidth: 1, borderColor: '#8C743D', borderBottomWidth: 3, borderBottomColor: '#493A20', backgroundColor: '#2A2B32' }, trophySeal: { width: 43, height: 43, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#4B432E', borderWidth: 1, borderColor: '#AA8C44' }, trophiesTitle: { color: '#F3D985', fontSize: 12, fontWeight: '900' }, trophiesDetail: { color: '#D4CDAF', fontSize: 9, lineHeight: 13, marginTop: 3 }, bottomNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingHorizontal: 2 }, bottomNoteText: { flex: 1, color: '#9FB5CB', fontSize: 8, lineHeight: 13 }, signOut: { minHeight: 42, alignSelf: 'center', paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 7 }, signOutText: { color: '#EAA69B', fontSize: 10, fontWeight: '800' }, pressed: { opacity: .82, transform: [{ translateY: 1 }] },
});
