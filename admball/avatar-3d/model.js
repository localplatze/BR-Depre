import { normalizeAvatarConfig } from '../../app-2027/src/components/avatar-engine/config.js';

const color = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;

export function avatarAppearance(saved) {
  const clean = saved && Array.isArray(saved.parts)
    ? { ...saved, parts: saved.parts.filter(part => typeof part === 'string') }
    : saved;
  const config = normalizeAvatarConfig(clean);
  const part = prefix => config.parts.find(id => id.startsWith(prefix))?.slice(prefix.length);
  return {
    body: part('body-'),
    hair: part('hair-front-'),
    jersey: part('jersey-'),
    longSleeves: part('sleeves-')?.endsWith('-long'),
    glasses: config.parts.includes('accessory-glasses'),
    bandana: config.parts.includes('accessory-headband'),
    beard: part('beard-'),
    colors: Object.fromEntries(Object.entries({
      SKIN: '#B97756', HAIR: '#241A18', JERSEY: '#126AC2', TRIM: '#A6F16A',
      EYE: '#49352D', BANDANA: '#F2C94C', GLASSES: '#FFFFFF',
    }).map(([key, fallback]) => [key, color(config.colors[key], fallback)])),
  };
}

// Coordinates use metres, Y up and +Z forward. Child positions are joint-local.
export function avatarModel(saved) {
  const a = avatarAppearance(saved);
  const width = a.body?.endsWith('robust') ? 1.13 : a.body?.endsWith('slim') ? .89 : 1;
  const nodes = [];
  const add = (name, parent, position, size, material, shape = 'sphere', rotation = 0) =>
    nodes.push({ name, parent, position, size, material, shape, rotation });
  add('hips', null, [0, .94, 0], [.21 * width, .13, .12], 'SHORTS');
  add('chest', 'hips', [0, .25, 0], [.245 * width, .275, .135], 'JERSEY');
  add('collar', 'chest', [0, .224, .017], [.108, .049, .085], 'TRIM');
  add('neck', 'chest', [0, .269, 0], [.079, .095, .067], 'SKIN');
  add('head', 'neck', [0, .188, .012], [.167, .207, .155], 'SKIN');
  if (a.jersey === 'vertical' || a.jersey === 'pinstripe') {
    for (const x of [-.084, .084]) {
      add('stripe-' + x, 'chest', [x, 0, .115], [.028, .222, .023], 'TRIM');
    }
  } else if (a.jersey && a.jersey !== 'solid') {
    add('jersey-detail', 'chest', [0, 0, .124], [.164, .046, .019], 'TRIM',
      'sphere', a.jersey === 'diagonal' ? -.63 : a.jersey === 'central' ? Math.PI / 2 : 0);
  }
  for (const side of [-1, 1]) {
    const suffix = side === -1 ? 'L' : 'R';
    add('ear' + suffix, 'head', [side * .156, -.014, 0], [.036, .052, .026], 'SKIN');
    add('eye' + suffix, 'head', [side * .062, .008, .138], [.037, .022, .018], 'WHITE');
    add('iris' + suffix, 'eye' + suffix, [0, 0, .016], [.015, .016, .007], 'EYE');
    if (a.glasses) add('glasses' + suffix, 'eye' + suffix, [0, 0, .031], [.044, .032, .012], 'GLASSES', 'ring');

    const arm = 'arm' + suffix;
    const forearm = 'forearm' + suffix;
    add(arm, 'chest', [side * .225 * width, .15, 0], null, null, 'joint', side * .14);
    add('sleeve' + suffix, arm, [0, -.095, 0], [.088, .14, .086], 'JERSEY');
    add(forearm, arm, [0, -.235, 0], null, null, 'joint');
    add('forearm-mesh' + suffix, forearm, [0, -.10, 0], [.061, .137, .061], a.longSleeves ? 'JERSEY' : 'SKIN');
    add('hand' + suffix, forearm, [0, -.237, 0], [.058, .077, .048], 'SKIN');

    const leg = 'leg' + suffix;
    const shin = 'shin' + suffix;
    add(leg, 'hips', [side * .113 * width, -.046, 0], null, null, 'joint');
    add('shorts' + suffix, leg, [0, -.115, 0], [.103 * width, .168, .109], 'SHORTS');
    add('knee' + suffix, leg, [0, -.323, 0], [.074, .105, .077], 'SKIN');
    add(shin, leg, [0, -.365, 0], null, null, 'joint');
    add('sock' + suffix, shin, [0, -.205, 0], [.073, .225, .077], 'TRIM');
    add('boot' + suffix, shin, [0, -.465, .055], [.084, .06, .154], 'SHORTS');
  }
  add('nose', 'head', [0, -.043, .15], [.036, .05, .041], 'SKIN');
  add('mouth', 'head', [0, -.102, .131], [.052, .009, .015], 'MOUTH');
  if (a.beard && a.beard !== 'none') {
    const mustache = a.beard === 'mustache';
    add('beard', 'head', [0, mustache ? -.078 : -.144, .115],
      mustache ? [.062, .014, .027] : [.094, .045, .033], 'HAIR');
  }
  if (a.hair !== 'bald') {
    add('hair-cap', 'head', [0, .085, -.027], [.174, a.hair === 'buzz' ? .125 : .153, .158], 'HAIR');
    if (['curly', 'afro', 'coily'].includes(a.hair)) {
      const volume = a.hair === 'afro' ? 1.25 : 1;
      for (let i = 0; i < 10; i++) {
        const angle = i * Math.PI / 5;
        add('curl-' + i, 'head', [.127 * Math.cos(angle), .175 + .025 * Math.sin(2 * angle),
          .119 * Math.sin(angle)], [.065 * volume, .064 * volume, .065 * volume], 'HAIR');
      }
    }
    if (['bun', 'ponytail', 'long-wavy', 'braids', 'dreads', 'bob'].includes(a.hair)) {
      add('hair-back', 'head', [0, a.hair === 'bun' ? .125 : -.061, -.153],
        [.115, a.hair === 'bun' ? .09 : .20, .086], 'HAIR');
    }
  }
  if (a.bandana) add('bandana', 'head', [0, .102, .015], [.169, .027, .151], 'BANDANA');
  return { nodes, colors: { ...a.colors, SHORTS: '#131B2B', WHITE: '#F5F6F9', MOUTH: '#4C2423' } };
}
