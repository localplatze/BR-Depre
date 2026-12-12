import { normalizeAvatarConfig } from '../../app-2027/src/components/avatar-engine/config.js';

const color = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;

export function avatarAppearance(saved) {
  const clean = saved && Array.isArray(saved.parts)
    ? { ...saved, parts: saved.parts.filter(part => typeof part === 'string') }
    : saved;
  const config = normalizeAvatarConfig(clean);
  const part = prefix => config.parts.find(id => id.startsWith(prefix))?.slice(prefix.length);
  return {
    body: part('body-'), hair: part('hair-front-'), jersey: part('jersey-'),
    collar: part('collar-'), head: part('head-'), eyes: part('eyes-'),
    brows: part('brows-'), nose: part('nose-'), mouth: part('mouth-'),
    longSleeves: part('sleeves-')?.endsWith('-long'),
    glasses: config.parts.includes('accessory-glasses'),
    bandana: config.parts.includes('accessory-headband'),
    beard: part('beard-'),
    number: config.jerseyNumber,
    colors: Object.fromEntries(Object.entries({
      SKIN: '#B97756', HAIR: '#241A18', JERSEY: '#126AC2', TRIM: '#A6F16A',
      EYE: '#49352D', BANDANA: '#F2C94C', GLASSES: '#FFFFFF', NUMBER: '#F3F4EF',
    }).map(([key, fallback]) => [key, color(config.colors[key], fallback)])),
  };
}

// Coordinates use metres, Y up and +Z forward. Child positions are joint-local.
export function avatarModel(saved, role) {
  const a = avatarAppearance(saved);
  const width = a.body?.endsWith('robust') ? 1.11 : a.body?.endsWith('slim') ? .91 : 1;
  const headWidth = a.head?.endsWith('oval') ? .94 : a.head?.endsWith('square') ? 1.06 : 1;
  const longSleeves = a.longSleeves || role === 'keeper';
  const handColor = role === 'keeper' ? 'GLOVE' : 'SKIN';
  const nodes = [];
  const add = (name, parent, position, size, material, shape = 'sphere', rotation = 0) =>
    nodes.push({ name, parent, position, size, material, shape, rotation });

  add('hips', null, [0, .957, -.007], [.184 * width, .114, .098], 'SHORTS', 'pelvis');
  add('chest', 'hips', [0, .221, .007], [.218 * width, .266, .119], 'JERSEY', 'shirt');
  add('neck', 'chest', [0, .261, .004], [.055, .092, .055], 'SKIN', 'arm');
  add('collar', 'chest', [0, .236, .005], [.072, .023, .067], 'JERSEY');
  add('head', 'neck', [0, .202, .008], [.103 * headWidth, .136, .11], 'SKIN', 'face');

  for (const side of [-1, 1]) {
    const suffix = side === -1 ? 'L' : 'R';
    const x = side * .043 * headWidth;
    const eyeHeight = a.eyes === 'narrow' || a.eyes === 'wink' && side === -1 ? .005 : .008;
    add('ear' + suffix, 'head', [side * .096 * headWidth, -.016, -.002], [.017, .035, .016], 'SKIN', 'face');
    add('ear-fold' + suffix, 'ear' + suffix, [side * .008, -.004, .010], [.005, .015, .005], 'SKIN_SHADE');
    add('eye' + suffix, 'head', [x, .015, .082], [.024, eyeHeight, .010], 'WHITE');
    add('iris' + suffix, 'eye' + suffix, [0, 0, .008], [.0075, eyeHeight * .96, .004], 'EYE');
    add('pupil' + suffix, 'iris' + suffix, [0, 0, .003], [.0035, eyeHeight * .56, .002], 'INK');
    add('eyelid' + suffix, 'eye' + suffix, [0, eyeHeight * .89, .001], [.025, .0045, .010], 'SKIN_SHADE', 'sphere', side * -.09);
    add('brow' + suffix, 'head', [x, .041, .087], [.028, a.brows === 'bold' ? .007 : .0045, .006], 'HAIR',
      'sphere', side * (['angry', 'determined'].includes(a.brows) ? .23 : -.08));
    if (a.glasses) {
      add('glasses' + suffix, 'eye' + suffix, [0, 0, .021], [.031, .022, .012], 'GLASSES', 'ring');
    }

    const arm = 'arm' + suffix;
    const forearm = 'forearm' + suffix;
    add(arm, 'chest', [side * .189 * width, .154, -.003], null, null, 'joint', side * .085);
    add('upper-arm' + suffix, arm, [0, -.117, .003], [.049, .136, .049], longSleeves ? 'JERSEY' : 'SKIN', 'arm');
    add('sleeve' + suffix, arm, [0, -.059, -.001], [.067, .119, .063], 'JERSEY', 'sleeve');
    if (!longSleeves) add('sleeve-hem' + suffix, arm, [0, -.171, .001], [.051, .012, .048], 'TRIM');
    add(forearm, arm, [0, -.235, .002], null, null, 'joint');
    add('forearm-mesh' + suffix, forearm, [0, -.094, .006], [.044, .140, .044], longSleeves ? 'JERSEY' : 'SKIN', 'arm');
    const hand = 'hand' + suffix;
    const glove = role === 'keeper' ? 1.24 : 1;
    add(hand, forearm, [0, -.230, .009], [.035 * glove, .071 * glove, .027 * glove], handColor, 'palm');
    add('thumb' + suffix, hand, [-side * .028 * glove, -.014, .007], [.013 * glove, .032 * glove, .014 * glove], handColor, 'sphere', -side * .40);
    if (role === 'keeper') {
      add('glove-strap' + suffix, hand, [0, .053, 0], [.035, .014, .030], 'INK');
      add('glove-back' + suffix, hand, [0, -.009, -.018], [.032, .043, .010], 'GLOVE_TRIM');
    }

    const leg = 'leg' + suffix;
    const shin = 'shin' + suffix;
    add(leg, 'hips', [side * .101 * width, -.063, .007], null, null, 'joint');
    add('shorts' + suffix, leg, [0, -.132, .005], [.088 * width, .185, .083], 'SHORTS', 'shorts');
    add('shorts-seam' + suffix, leg, [side * .075 * width, -.173, .013], [.006, .118, .017], 'TRIM', 'sphere', side * -.03);
    add('knee' + suffix, leg, [0, -.325, .005], [.060, .095, .063], 'SKIN', 'arm');
    add(shin, leg, [0, -.365, 0], null, null, 'joint');
    add('sock' + suffix, shin, [0, -.205, .001], [.064, .230, .070], 'TRIM', 'calf');
    add('sock-rib' + suffix, shin, [0, -.025, .004], [.060, .021, .063], 'TRIM');
    add('sock-stripe' + suffix, shin, [0, -.045, .002], [.060, .012, .063], 'SHORTS');
    const shoe = 'boot' + suffix;
    add(shoe, shin, [0, -.453, .051], [.071, .066, .145], 'BOOT', 'boot');
    add('sole' + suffix, shoe, [0, -.041, .003], [.070, .016, .140], 'SOLE', 'boot');
    add('boot-panel' + suffix, shoe, [side * .050, -.002, .026], [.020, .023, .084], 'TRIM', 'sphere', side * .13);
    for (let lace = 0; lace < 3; lace++) {
      add('lace-' + suffix + lace, shoe, [0, .046 - lace * .006, .018 + lace * .019], [.033, .004, .004], 'INK');
    }
  }
  const noseWidth = a.nose === 'wide' ? .016 : a.nose === 'small' ? .009 : .013;
  add('nostrilL', 'head', [-noseWidth, -.041, .114], [.0045, .0025, .004], 'SKIN_SHADE');
  add('nostrilR', 'head', [noseWidth, -.041, .114], [.0045, .0025, .004], 'SKIN_SHADE');
  const mouthHeight = ['open', 'grin', 'laugh'].includes(a.mouth) ? .007 : .003;
  add('mouth', 'head', [0, -.066, .091], [.029, mouthHeight, .012], 'MOUTH');
  add('lower-lip', 'mouth', [0, -.007, .003], [.026, .006, .008], 'LIP');
  if (a.glasses) add('glasses-bridge', 'head', [0, .020, .106], [.018, .0035, .008], 'GLASSES');

  if (a.beard && a.beard !== 'none') {
    const mustache = ['mustache', 'handlebar', 'pencil', 'chevron'].includes(a.beard);
    if (mustache) add('mustache', 'head', [0, -.051, .087], [.032, .007, .011], 'HAIR');
    else {
      add('beard', 'head', [0, -.087, .041], [a.beard === 'goatee' ? .029 : .069, .045, .051], 'HAIR', 'face');
    }
  }
  if (a.hair !== 'bald') {
    const buzz = a.hair === 'buzz';
    const curled = ['curly', 'afro', 'coily', 'high-top'].includes(a.hair);
    const volume = a.hair === 'afro' ? 1.34 : a.hair === 'coily' ? .92 : 1;
    add('hair-cap', 'head', [0, 0, 0],
      [.104 * headWidth, buzz ? .136 : .140, .111], 'HAIR', 'scalp');
    if (curled) {
      add('hair-volume', 'head', [0, 0, 0],
        [.104 * headWidth * volume, .140 * volume, .111 * volume], 'HAIR', 'curls');
    }
    if (['bun', 'ponytail', 'long-wavy', 'braids', 'dreads', 'bob', 'mullet', 'side-braid'].includes(a.hair)) {
      const bun = a.hair === 'bun';
      add('hair-back', 'head', [0, bun ? .058 : -.043, -.102], [.075, bun ? .052 : .12, .047], 'HAIR', 'arm');
    }
  }
  if (a.bandana) add('bandana', 'head', [0, .053, -.004], [.108, .020, .108], 'BANDANA');

  return {
    nodes, appearance: a,
    colors: {
      ...a.colors, SKIN_SHADE: a.colors.SKIN, LIP: a.colors.SKIN,
      SHORTS: '#182134', BOOT: '#29354D', SOLE: '#0C121D', INK: '#141C25',
      WHITE: '#F1EDE6', MOUTH: '#4E2924', GLOVE: '#F0EFEB', GLOVE_TRIM: a.colors.TRIM,
    },
  };
}
