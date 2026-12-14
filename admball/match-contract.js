export const MATCH_CONFIG_VERSION = 1;
export const TEAM_SIZES = Object.freeze([1, 2, 3, 4]);
export const MATCH_TIMES = Object.freeze([120, 180, 300]);
export const SOLO_MATCH_TIMES = Object.freeze([60, 120, 180, 240, 300]);
export const MATCH_STATUS = Object.freeze({
  CREATED: 'created',
  WAITING: 'waiting',
  READY: 'ready',
  PLAYING: 'playing',
  FINISHED: 'finished',
  CANCELLED: 'cancelled',
  ABANDONED: 'abandoned',
});

export const MATCH_FORMATS = Object.freeze({
  classic: Object.freeze({ configurableTime: true, goalTarget: null, overtimeSeconds: 60 }),
  goldenGoal: Object.freeze({ configurableTime: true, goalTarget: 1, overtimeSeconds: 0 }),
  firstToThree: Object.freeze({ configurableTime: false, goalTarget: 3, limitSeconds: 300 }),
  goalRush: Object.freeze({ configurableTime: false, goalTarget: null, limitSeconds: 90 }),
});

function requireOption(value, options, field) {
  if (!options.includes(value)) throw new RangeError(`Valor inválido para ${field}`);
  return value;
}

export function createMatchConfig(options = {}) {
  const kind = requireOption(options.kind ?? 'online', ['solo', 'online'], 'kind');
  const kingCourt = kind === 'online' && options.kingCourt === true;
  const teamSize = kingCourt ? 1 : requireOption(options.teamSize ?? 1, TEAM_SIZES, 'teamSize');
  const format = requireOption(options.format ?? 'classic', Object.keys(MATCH_FORMATS), 'format');
  const preset = MATCH_FORMATS[format];
  const defaultTime = teamSize < 3 ? 120 : teamSize === 3 ? 180 : 300;
  const durationSeconds = preset.configurableTime
    ? requireOption(options.durationSeconds ?? defaultTime, kind === 'solo' ? SOLO_MATCH_TIMES : MATCH_TIMES, 'durationSeconds')
    : preset.limitSeconds;

  return {
    version: MATCH_CONFIG_VERSION,
    kind,
    access: kind === 'solo' ? 'local' : requireOption(options.access ?? 'open', ['open', 'private'], 'access'),
    format,
    teamSize,
    durationSeconds,
    series: kind === 'solo' || kingCourt ? 'single' : requireOption(options.series ?? 'single', ['single', 'bestOfThree'], 'series'),
    difficulty: kind === 'solo'
      ? requireOption(options.difficulty ?? 'medium', ['easy', 'medium', 'hard'], 'difficulty')
      : null,
    fillWithBots: kind === 'solo' || (!kingCourt && options.fillWithBots === true),
    ...(kingCourt ? { kingCourt: true } : {}),
    field: {
      size: format === 'goalRush' ? 1 : teamSize,
      turf: options.field?.turf ?? 'classic',
      lighting: requireOption(options.field?.lighting ?? 'day', ['day', 'night'], 'lighting'),
    },
    ballModel: options.ballModel ?? 'classic',
  };
}
