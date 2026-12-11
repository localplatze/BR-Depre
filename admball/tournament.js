export const TOURNAMENT_SIZES = [2, 4, 8];
export const TOURNAMENT_MODES = ['shootout', 'football'];

export function bracketRounds(tournament) {
  return Object.values(tournament?.rounds || {}).sort((a, b) => a.number - b.number);
}

export function roundMatches(round) {
  return Object.values(round?.matches || {}).sort((a, b) => a.number - b.number);
}

export function roundLabel(size, number) {
  const remaining = size / 2 ** number;
  return remaining === 8 ? 'Quartas de final' : remaining === 4 ? 'Semifinais' : 'Final';
}
