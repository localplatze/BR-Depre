import { calculateUserRoundScore } from './restaUm';

export const FORMULA_DEPRE_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

export function isFormulaRound(round) {
  return round?.tournamentConfig?.superliga?.enabled === true
    || round?.tournamentConfig?.superliga === true
    || round?.tournaments?.includes?.('superliga')
    || round?.tournamentConfig?.formulaDepre?.enabled === true
    || round?.tournamentConfig?.formulaDepre === true
    || round?.tournaments?.includes?.('formulaDepre');
}

export function calculateFormulaSeason(rounds, participants, assignments = {}, teams = []) {
  const standings = {};
  const roundsPayload = {};
  const orderedRounds = asArray(rounds)
    .filter((round) => Number(round?.status) === 2 && isFormulaRound(round))
    .sort((a, b) => Number(a.roundNumber || a.seqNumber || 0) - Number(b.roundNumber || b.seqNumber || 0)
      || Number(a.finishTimestamp || 0) - Number(b.finishTimestamp || 0));

  orderedRounds.forEach((round, index) => {
    const scores = participants.map((player) => ({
      userId: player.uid,
      displayName: player.customTeamName?.trim() || player.teamName?.trim() || player.name || player.uid,
      teamId: assignments[player.uid] || '',
      roundScore: calculateUserRoundScore(round, player.uid),
    })).sort((a, b) => b.roundScore - a.roundScore || a.displayName.localeCompare(b.displayName, 'pt-BR'));

    let rank = 1;
    let cursor = 0;
    const ranked = [];
    while (cursor < scores.length) {
      let end = cursor + 1;
      while (end < scores.length && scores[end].roundScore === scores[cursor].roundScore) end += 1;
      scores.slice(cursor, end).forEach((entry) => ranked.push({ ...entry, rank, formulaPoints: FORMULA_DEPRE_POINTS[rank - 1] || 0 }));
      rank += end - cursor;
      cursor = end;
    }

    const roundNumber = Number(round.roundNumber || round.seqNumber || index + 1);
    const roundId = String(round.id || `round-${roundNumber}`);
    roundsPayload[roundId] = {
      roundId,
      roundNumber,
      label: `R${roundNumber}`,
      source: 'global-round',
      results: Object.fromEntries(ranked.map((entry) => [entry.userId, {
        displayName: entry.displayName,
        teamId: entry.teamId,
        rank: entry.rank,
        roundScore: entry.roundScore,
        formulaPoints: entry.formulaPoints,
      }])),
    };

    ranked.forEach((entry) => {
      if (!standings[entry.userId]) standings[entry.userId] = {
        userId: entry.userId, displayName: entry.displayName, teamId: entry.teamId,
        totalFormulaPoints: 0, wins: 0, podiums: 0, bestRank: Infinity,
        bestRoundScore: -Infinity, bestRoundLabel: '',
      };
      const total = standings[entry.userId];
      total.totalFormulaPoints += entry.formulaPoints;
      total.teamId = entry.teamId;
      if (entry.rank === 1) total.wins += 1;
      if (entry.rank <= 3) total.podiums += 1;
      if (entry.roundScore > total.bestRoundScore || (entry.roundScore === total.bestRoundScore && entry.rank < total.bestRank)) {
        total.bestRoundScore = entry.roundScore;
        total.bestRank = entry.rank;
        total.bestRoundLabel = `R${roundNumber} (${entry.roundScore} pts)`;
      }
    });
  });

  const rows = Object.values(standings).sort((a, b) => b.totalFormulaPoints - a.totalFormulaPoints || b.wins - a.wins || a.displayName.localeCompare(b.displayName, 'pt-BR'));
  const constructorMap = Object.fromEntries(teams.map((team) => [team.id, {
    teamId: team.id, teamName: team.name, totalFormulaPoints: 0, wins: 0, podiums: 0, drivers: [],
  }]));
  rows.forEach((driver) => {
    const constructor = constructorMap[driver.teamId];
    if (!constructor) return;
    constructor.totalFormulaPoints += driver.totalFormulaPoints;
    constructor.wins += driver.wins;
    constructor.podiums += driver.podiums;
    constructor.drivers.push(driver.userId);
  });
  return {
    rounds: roundsPayload,
    roundsProcessed: Object.keys(roundsPayload).length,
    standings,
    rows,
    constructors: Object.values(constructorMap).sort((a, b) => b.totalFormulaPoints - a.totalFormulaPoints || a.teamName.localeCompare(b.teamName, 'pt-BR')),
  };
}

function asArray(value) {
  return Array.isArray(value) ? value.filter(Boolean) : Object.entries(value || {}).map(([id, item]) => ({ id, ...(item || {}) }));
}
