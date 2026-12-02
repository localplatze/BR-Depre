import Svg, { Circle, Ellipse, Path } from 'react-native-svg';

export const TROPHY_CATEGORIES = [
  { id: 'superliga', name: 'Superliga', importance: 100 },
  { id: 'supercopa', name: 'Supercopa', importance: 90 },
  { id: 'recopa', name: 'Recopa', importance: 80 },
  { id: 'libertadores', name: 'Libertadores', importance: 80 },
  { id: 'formula_depre', name: 'Fórmula Deprê', importance: 70 },
  { id: 'resta_um', name: 'Resta Um', importance: 70 },
  { id: 'cinturoes', name: 'Qtd de Cinturões', importance: 70 },
  { id: 'rebaixamento', name: 'Rebaixamento', importance: 65 },
  { id: 'serie_b', name: 'Série B', importance: 60 },
  { id: 'serie_c', name: 'Série C', importance: 50 },
];

const COLORS = {
  superliga: ['#F6D66B', '#E6A82E', '#207A53'],
  supercopa: ['#E8F4FF', '#7FC0F0', '#15569A'],
  recopa: ['#FFF0A8', '#D3A336', '#855827'],
  libertadores: ['#F5D477', '#B98731', '#573A20'],
  formula_depre: ['#E8F0F8', '#9AA8B8', '#39495C'],
  resta_um: ['#B9F276', '#58AF8A', '#174D53'],
  cinturoes: ['#F8D968', '#D59A29', '#7A4618'],
  rebaixamento: ['#FFC1B7', '#EC6B5E', '#812C36'],
  serie_b: ['#E9F1F6', '#9FB2C3', '#526778'],
  serie_c: ['#F4C28E', '#C77A43', '#74452E'],
};

export default function TrophyArtwork({ typeId, typeName = '', size = 68 }) {
  const normalized = String(typeId || typeName).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
  const key = TROPHY_CATEGORIES.some((category) => category.id === typeId) ? typeId : getKeyFromName(normalized);
  const [light, gold, dark] = COLORS[key] || COLORS.superliga;
  return <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel={`Troféu ${typeName || TROPHY_CATEGORIES.find((item) => item.id === key)?.name || 'histórico'}`}>
    <Ellipse cx="50" cy="92" rx="28" ry="4" fill="#020B17" opacity=".42" />
    {key === 'formula_depre' ? <Tire light={light} gold={gold} dark={dark} />
      : key === 'cinturoes' ? <Belt light={light} gold={gold} dark={dark} />
        : key === 'resta_um' ? <Survivor light={light} gold={gold} dark={dark} />
          : key === 'rebaixamento' ? <Relegation light={light} gold={gold} dark={dark} />
            : <Cup kind={key} light={light} gold={gold} dark={dark} />}
  </Svg>;
}

function getKeyFromName(value) {
  if (value.includes('superliga')) return 'superliga';
  if (value.includes('supercopa')) return 'supercopa';
  if (value.includes('recopa')) return 'recopa';
  if (value.includes('libertadores')) return 'libertadores';
  if (value.includes('formula')) return 'formula_depre';
  if (value.includes('resta')) return 'resta_um';
  if (value.includes('cintur')) return 'cinturoes';
  if (value.includes('rebaix')) return 'rebaixamento';
  if (value.includes('seriec')) return 'serie_c';
  if (value.includes('serieb')) return 'serie_b';
  return '';
}

function Cup({ kind, light, gold, dark }) {
  const narrow = kind === 'libertadores';
  const bowl = narrow ? 'M37 15h26l-3 25c-1 10-5 17-10 21-5-4-9-11-10-21L37 15Z' : 'M30 15h40l-4 26c-2 12-8 20-16 24-8-4-14-12-16-24l-4-26Z';
  return <>
    <Path d={bowl} fill={gold} stroke={dark} strokeWidth="3" strokeLinejoin="round" />
    {!narrow && <><Path d="M31 22H20c0 15 5 24 16 27M69 22h11c0 15-5 24-16 27" fill="none" stroke={light} strokeWidth="6" strokeLinecap="round" /><Path d="M42 25v27" stroke={light} strokeWidth="3" opacity=".8" /></>}
    {narrow && <><Path d="M38 23C25 18 20 27 22 37c2 11 10 15 18 14M62 23c13-5 18 4 16 14-2 11-10 15-18 14" fill="none" stroke={gold} strokeWidth="5" /><Path d="M50 15v43" stroke={light} strokeWidth="3" /></>}
    {kind === 'superliga' && <><Path d="M45 17v38M55 17v38" stroke="#247751" strokeWidth="3" /><Circle cx="50" cy="35" r="6" fill="#2A8054" stroke={light} strokeWidth="2" /></>}
    {kind === 'supercopa' && <Path d="M42 28h16v16H42zM46 32h8M50 28v16" stroke={light} strokeWidth="2" fill="none" />}
    {(kind === 'serie_b' || kind === 'serie_c') && <><Circle cx="50" cy="36" r="11" fill={light} stroke={dark} strokeWidth="2" /><Path d={kind === 'serie_b' ? 'M46 29h7c5 0 5 6 0 7h-6m0 0h7c5 0 5 7 0 7h-8' : 'M57 31c-2-3-12-4-14 1-1 2 1 4 4 4h6c5 0 6 6 2 8-3 2-10 1-13-1'} fill="none" stroke={dark} strokeWidth="2.5" strokeLinecap="round" /></>}
    {kind === 'libertadores' && <Circle cx="50" cy="40" r="7" fill={light} stroke={dark} strokeWidth="2" />}
    {kind === 'recopa' && <><Path d="m50 27 2.8 6 6.6.9-4.8 4.6 1.2 6.5-5.8-3.1-5.8 3.1 1.2-6.5-4.8-4.6 6.6-.9L50 27Z" fill={light} /><Path d="M26 16 18 11m56 5 8-5" stroke={light} strokeWidth="3" /></>}
    <Path d="M45 61h10v12H45zM38 72h24v7H38z" fill={gold} stroke={dark} strokeWidth="2" />
    <Path d="M30 80h40v9H30z" fill={dark} stroke={light} strokeWidth="2" />
  </>;
}

function Tire({ light, gold, dark }) {
  return <>
    <Circle cx="50" cy="43" r="29" fill={dark} stroke={gold} strokeWidth="4" />
    <Circle cx="50" cy="43" r="18" fill="#09182B" stroke={light} strokeWidth="4" />
    <Circle cx="50" cy="43" r="8" fill={gold} />
    {[0, 45, 90, 135].map((angle) => <Path key={angle} d="M50 13v8M50 65v8M20 43h8M72 43h8" stroke={light} strokeWidth="3" transform={`rotate(${angle} 50 43)`} />)}
    <Path d="M39 74h22v6H39zM31 80h38v9H31z" fill={gold} stroke={dark} strokeWidth="2" />
  </>;
}

function Belt({ light, gold, dark }) {
  return <>
    <Path d="M18 30 31 22l10 7h18l10-7 13 8-5 38-13-6H36l-13 6-5-38Z" fill={gold} stroke={dark} strokeWidth="3" strokeLinejoin="round" />
    <Path d="M39 30h22v38H39z" fill={light} stroke={dark} strokeWidth="3" />
    <Path d="m50 36 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1 3-6Z" fill={dark} />
    <Circle cx="27" cy="45" r="5" fill={light} /><Circle cx="73" cy="45" r="5" fill={light} />
    <Path d="M39 70h22v7H39zM31 78h38v10H31z" fill={dark} stroke={light} strokeWidth="2" />
  </>;
}

function Survivor({ light, gold, dark }) {
  return <>
    <Path d="M20 75c9-7 17-7 26 0s17 7 26 0 13-7 18-3v12H20V75Z" fill={dark} stroke={gold} strokeWidth="2" />
    <Path d="M28 65h44v8H28zM35 57h30v8H35z" fill={gold} stroke={dark} strokeWidth="2" />
    <Circle cx="50" cy="28" r="8" fill={light} stroke={dark} strokeWidth="2" />
    <Path d="M50 37v17m0-11-11 8m11-8 11 8m-11 3-8 12m8-12 8 12" fill="none" stroke={light} strokeWidth="5" strokeLinecap="round" />
    <Path d="m41 14 2 4m14-4-2 4" stroke={gold} strokeWidth="3" strokeLinecap="round" />
  </>;
}

function Relegation({ light, gold, dark }) {
  return <>
    <Path d="M50 10 78 20v25c0 20-12 32-28 41C34 77 22 65 22 45V20l28-10Z" fill={dark} stroke={gold} strokeWidth="3" />
    <Path d="M50 25v31m0 0L37 44m13 12 13-12" fill="none" stroke={light} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
    <Path d="M34 72h32v7H34z" fill={gold} />
  </>;
}
