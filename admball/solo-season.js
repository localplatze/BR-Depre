export const DIVISIONS = ['A', 'B', 'C', 'D'];

export function shuffled(items, random = Math.random) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

export function leagueRounds(teams, returnLeg = false) {
  const order = [...teams];
  if (order.length % 2) order.push(null);
  const positions = new Map(order.map((id, index) => [id, index]));
  const rotating = order.length - 1;
  const first = Array.from({ length: order.length - 1 }, (_, round) => {
    const games = [];
    for (let slot = 0; slot < order.length / 2; slot++) {
      const left = order[slot], right = order[order.length - 1 - slot];
      if (!left || !right) continue;
      const homeLeft = slot === 0 ? round % 2 === 0
        : (positions.get(right) - positions.get(left) + rotating) % rotating <= (rotating - 1) / 2;
      games.push(homeLeft ? { home: left, away: right } : { home: right, away: left });
    }
    order.unshift(order.splice(rotating - 1, 1)[0]);
    return games;
  });
  return returnLeg ? [...first, ...first.map(round => round.map(({ home, away }) => ({ home: away, away: home })))] : first;
}

export function standings(teams, games, direct = false) {
  const table = Object.fromEntries(teams.map(id => [id, { id, points: 0, played: 0, wins: 0, draws: 0, losses: 0, scored: 0, conceded: 0 }]));
  for (const { home, away, score } of games) {
    if (!score || !table[home] || !table[away]) continue;
    for (const [id, goals, against] of [[home, score[0], score[1]], [away, score[1], score[0]]]) {
      const row = table[id];
      row.played++;
      row.scored += goals;
      row.conceded += against;
      if (goals > against) { row.points += 3; row.wins++; }
      else if (goals === against) { row.points++; row.draws++; }
      else row.losses++;
    }
  }
  const compare = (a, b) => b.points - a.points || b.wins - a.wins
    || (b.scored - b.conceded) - (a.scored - a.conceded) || b.scored - a.scored;
  const rows = Object.values(table).sort(compare);
  if (direct) {
    for (let start = 0; start < rows.length;) {
      let end = start + 1;
      while (end < rows.length && compare(rows[start], rows[end]) === 0) end++;
      if (end - start === 2) {
        const first = rows[start].id, second = rows[start + 1].id;
        const difference = games.reduce((total, game) => {
          if (!game.score) return total;
          const [home, away] = game.score;
          if (game.home === first && game.away === second) return total + home - away;
          if (game.home === second && game.away === first) return total + away - home;
          return total;
        }, 0);
        if (difference < 0) [rows[start], rows[start + 1]] = [rows[start + 1], rows[start]];
      }
      start = end;
    }
  }
  return rows;
}

function groupPhase(name, groups, returnLeg) {
  const schedules = groups.map(group => leagueRounds(group, returnLeg));
  return { name, groups, rounds: schedules[0].map((_, index) => schedules.flatMap(rounds => rounds[index])), cursor: 0 };
}

function knockout(name, pairs) {
  return { name, pairs, rounds: [
    pairs.map(([seed, opponent]) => ({ home: opponent, away: seed })),
    pairs.map(([seed, opponent]) => ({ home: seed, away: opponent })),
  ], cursor: 0 };
}

const bracketPairs = ids => Array.from({ length: ids.length / 2 }, (_, index) => [ids[index], ids.at(-1 - index)]);
const groupBracket = ids => Array.from({ length: ids.length / 2 }, (_, index) => {
  const offset = Math.floor(index / 4) * 8;
  const slot = index % 4;
  return [ids[offset + slot], ids[offset + [5, 4, 7, 6][slot]]];
});
const leagueIds = division => division.phases[0].groups.flat();
const stage = division => division.phases.at(-1);
const gameList = phase => phase.rounds.flat();

function groupRanks(phase) {
  return phase.groups.map(group => standings(group, gameList(phase), true).map(row => row.id));
}

function addPhase(division, phase) { division.phases.push(phase); }

function advanceDivision(tier, division, random) {
  const phase = stage(division);
  const rankCampaign = ids => standings(ids, division.phases.flatMap(gameList)).map(row => row.id);
  if (phase.groups) {
    const ranks = groupRanks(phase);
    const table = ranks[0];
    if (tier === 'A') { division.champion = table[0]; division.down = table.slice(-4); }
    if (tier === 'B') {
      division.champion = table[0];
      division.up = table.slice(0, 2);
      division.down = table.slice(-4);
      return addPhase(division, knockout('Playoffs de acesso', [[table[2], table[5]], [table[3], table[4]]]));
    }
    if (tier === 'C') {
      if (division.phases.length === 1) {
        division.down = table.slice(-(table.length >= 28 ? 6 : 2));
        return addPhase(division, groupPhase('Quadrangulares', [[0, 3, 4, 7], [1, 2, 5, 6]].map(group => group.map(index => table[index])), true));
      }
      division.up = ranks.flatMap(group => group.slice(0, 2));
      const leaders = ranks.map(group => group[0]);
      const final = rankCampaign(leagueIds(division)).filter(id => leaders.includes(id));
      return addPhase(division, knockout('Final', [final]));
    }
    if (tier === 'D') {
      const pairs = ranks.flatMap((group, index) => {
        if (index % 2) return [];
        const other = ranks[index + 1];
        return [[group[0], other[3]], [other[1], group[2]], [other[0], group[3]], [group[1], other[2]]];
      });
      return addPhase(division, knockout('Segunda fase', pairs));
    }
  } else {
    const winners = [], losers = [];
    let seeds;
    if (tier === 'D' && phase.name === 'Semifinais e playoffs') {
      seeds = new Map(rankCampaign(leagueIds(division)).map((id, index) => [id, index]));
    }
    phase.pairs.forEach(([seed, opponent], index) => {
      const dPlayoff = seeds && index >= 2;
      const [ida, volta] = phase.rounds.map(round => round[index]);
      const difference = ida.score[1] + volta.score[0] - ida.score[0] - volta.score[1];
      const winner = difference > 0 ? seed : difference < 0 ? opponent
        : dPlayoff ? (seeds.get(seed) < seeds.get(opponent) ? seed : opponent)
          : (random() < .5 ? seed : opponent);
      if (!difference && !dPlayoff) volta.penaltyWinner = winner;
      winners.push(winner);
      losers.push(winner === seed ? opponent : seed);
    });
    if (tier === 'B') division.up.push(...winners);
    if (tier === 'C') division.champion = winners[0];
    if (tier === 'D') {
      switch (phase.name) {
        case 'Segunda fase':
          return addPhase(division, knockout('Terceira fase', groupBracket(winners)));
        case 'Terceira fase':
          return addPhase(division, knockout('Oitavas de final', groupBracket(winners)));
        case 'Oitavas de final': {
          const seed = rankCampaign(leagueIds(division)).filter(id => winners.includes(id));
          return addPhase(division, knockout('Quartas de final', [0, 3, 1, 2].map(index => [seed[index], seed[7 - index]])));
        }
        case 'Quartas de final': {
          division.up = winners;
          const seeds = rankCampaign(leagueIds(division));
          const playoff = seeds.filter(id => losers.includes(id));
          const semifinal = [[winners[0], winners[1]], [winners[2], winners[3]]]
            .map(pair => pair.sort((a, b) => seeds.indexOf(a) - seeds.indexOf(b)));
          const next = knockout('Semifinais e playoffs', [...semifinal, ...bracketPairs(playoff)]);
          return addPhase(division, next);
        }
        case 'Semifinais e playoffs': {
          division.up.push(...winners.slice(2));
          const final = rankCampaign(leagueIds(division)).filter(id => winners.slice(0, 2).includes(id));
          return addPhase(division, knockout('Final', [final]));
        }
        case 'Final':
          division.champion = winners[0];
      }
    }
  }
  division.finished = true;
}

function createDivisions(clubs, tiers, random) {
  const groups = DIVISIONS.map(tier => shuffled(tiers[tier], random));
  const dGroups = Array.from({ length: 16 }, () => []);
  if (groups[3].every(id => Number.isInteger(clubs[id].group))) {
    groups[3].forEach(id => dGroups[clubs[id].group].push(id));
  } else {
    groups[3].forEach((id, index) => dGroups[index % 16].push(id));
  }
  return Object.fromEntries(DIVISIONS.map((tier, index) => [tier, {
    up: [], down: [],
    phases: [groupPhase(tier === 'D' ? 'Fase de grupos' : 'Pontos corridos', tier === 'D' ? dGroups : [groups[index]], tier !== 'C')],
  }]));
}

export function createSeason(catalog, clubId, startAt = 'start', random = Math.random) {
  const clubs = Object.fromEntries(DIVISIONS.flatMap(tier => catalog[tier].map(club => [club.id, club])));
  const tiers = Object.fromEntries(DIVISIONS.map(tier => [tier, catalog[tier].map(club => club.id)]));
  if (!clubs[clubId] || Object.keys(clubs).length !== 156
      || DIVISIONS.some((tier, index) => tiers[tier].length !== [20, 20, 20, 96][index])) throw new Error('Elenco de campeonato incompleto.');
  const season = { version: 1, year: 2026, clubId, clubs, divisions: createDivisions(clubs, tiers, random), history: [] };
  if (startAt === 'late') {
    const phase = stage(season.divisions[clubDivision(season)]);
    const skip = Math.max(0, phase.rounds.length - 4);
    for (let index = 0; index < skip; index++) playSeasonRound(season, null, random);
  }
  return season;
}

export function clubDivision(season) {
  return DIVISIONS.find(tier => leagueIds(season.divisions[tier]).includes(season.clubId));
}

export function nextSeasonGame(season) {
  const division = season.divisions[clubDivision(season)];
  const phase = stage(division);
  const match = phase.rounds[phase.cursor]?.find(game => game.home === season.clubId || game.away === season.clubId);
  return match ? { ...match, phase: phase.name, round: phase.cursor + 1 } : null;
}

const simulatedGoals = (random, home) => {
  const chance = random();
  return chance < (home ? .21 : .27) ? 0 : chance < .57 ? 1 : chance < .84 ? 2 : chance < .96 ? 3 : 4;
};

export function playSeasonRound(season, playerScore, random = Math.random) {
  const userTier = clubDivision(season);
  for (const [tier, division] of Object.entries(season.divisions)) {
    if (division.finished) continue;
    const phase = stage(division);
    for (const game of phase.rounds[phase.cursor]) {
      const playerGame = tier === userTier && (game.home === season.clubId || game.away === season.clubId);
      game.score = playerGame && playerScore ? [...playerScore] : [simulatedGoals(random, true), simulatedGoals(random, false)];
    }
    phase.cursor++;
    if (phase.cursor === phase.rounds.length) advanceDivision(tier, division, random);
  }
}

export function seasonTable(season, tier, group = 0, phaseIndex = 0) {
  const phase = season.divisions[tier].phases[phaseIndex];
  return standings(phase.groups[group] || [], gameList(phase), true);
}

export function seasonFinished(season) {
  return DIVISIONS.every(tier => season.divisions[tier].finished);
}

export function startNextSeason(season, random = Math.random) {
  if (!seasonFinished(season)) return;
  const { A, B, C, D } = season.divisions;
  const keep = (division, removed) => leagueIds(division).filter(id => !removed.includes(id));
  const tiers = {
    A: [...keep(A, A.down), ...B.up],
    B: [...keep(B, [...B.up, ...B.down]), ...A.down, ...C.up],
    C: [...keep(C, [...C.up, ...C.down]), ...B.down, ...D.up],
    D: [...keep(D, D.up), ...C.down],
  };
  season.history.push({ year: season.year, divisions: Object.fromEntries(DIVISIONS.map(tier => {
    const { champion, up, down } = season.divisions[tier];
    return [tier, { champion, up, down }];
  })) });
  season.year++;
  season.divisions = createDivisions(season.clubs, tiers, random);
}
