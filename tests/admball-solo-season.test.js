import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  clubDivision, createSeason, leagueRounds, nextSeasonGame, playSeasonRound,
  seasonFinished, seasonTable, startNextSeason,
} from '../admball/solo-season.js';
import { footballMatchEnded } from '../admball/solo-match.js';
import { createSoloSeasonView } from '../admball/solo-season-view.js';
import { createMatchConfig } from '../admball/match-contract.js';

const catalog = JSON.parse(readFileSync(new URL('../admball/brazil-clubs-2026.json', import.meta.url)));
const random = () => .42;

test('solo aceita cada minuto de um a cinco sem ampliar os tempos online', () => {
  for (const durationSeconds of [60, 120, 180, 240, 300]) {
    assert.equal(createMatchConfig({kind: 'solo', durationSeconds}).durationSeconds, durationSeconds);
  }
  assert.throws(() => createMatchConfig({kind: 'online', durationSeconds: 60}), RangeError);
  assert.throws(() => createMatchConfig({kind: 'online', durationSeconds: 240}), RangeError);
});

test('turno e returno têm 38 rodadas sem repetir mandos', () => {
  const ids = catalog.A.map(club => club.id);
  const rounds = leagueRounds(ids, true);
  assert.equal(rounds.length, 38);
  assert.ok(rounds.every(round => round.length === 10 && new Set(round.flatMap(({ home, away }) => [home, away])).size === 20));
  assert.equal(new Set(rounds.flat().map(({ home, away }) => home + '/' + away)).size, 380);
  assert.ok(ids.every(id => [9, 10].includes(rounds.slice(0, 19).flat().filter(game => game.home === id).length)));
});

test('reta final simula rodadas anteriores e o placar sobrevive a reabrir o save', () => {
  let season = createSeason(catalog, catalog.B[0].id, 'late', random);
  const game = nextSeasonGame(season);
  assert.equal(game.round, 35);
  playSeasonRound(season, game.home === season.clubId ? [2, 1] : [1, 2], random);
  season = JSON.parse(JSON.stringify(season));
  assert.equal(nextSeasonGame(season).round, 36);
  const result = season.divisions.B.phases[0].rounds[34].find(match => match.home === game.home);
  assert.deepEqual(result.score, game.home === season.clubId ? [2, 1] : [1, 2]);
  assert.equal(seasonTable(season, 'B').find(row => row.id === season.clubId).played, 35);
  assert.equal(footballMatchEnded({ score: [1, 1], clock: 0 }, 'classic', true), true);
  assert.equal(footballMatchEnded({ score: [1, 1], clock: 0 }, 'classic'), false);
});

test('quatro divisões concluem fases e a próxima temporada aplica os acessos', () => {
  const season = createSeason(catalog, catalog.D[0].id, 'start', random);
  for (let week = 0; week < 40; week++) playSeasonRound(season, [2, 2], random);
  assert.equal(seasonFinished(season), true);
  const { A, B, C, D } = season.divisions;
  assert.deepEqual([A.down.length, B.up.length, B.down.length, C.up.length, C.down.length, D.up.length], [4, 4, 4, 4, 2, 6]);
  assert.equal(D.phases.flatMap(phase => phase.rounds.flat()).length, 610);
  const promoted = D.up[0];
  startNextSeason(season, random);
  assert.equal(season.year, 2027);
  assert.equal(season.history[0].divisions.D.champion, D.champion);
  assert.equal(season.divisions.C.phases[0].groups[0].length, 24);
  assert.ok(season.divisions.C.phases[0].groups[0].includes(promoted));
  assert.equal(clubDivision(season), D.up.includes(season.clubId) ? 'C' : 'D');
});

test('tela registra placar de visitante apenas no save local e ignora conclusão duplicada', (context) => {
  const season = createSeason(catalog, catalog.A[0].id, 'start', random);
  let game = nextSeasonGame(season);
  if (game.home === season.clubId) {
    playSeasonRound(season, null, random);
    game = nextSeasonGame(season);
  }
  assert.equal(game.away, season.clubId);
  const key = 'admball.solo-season.v1.test-user';
  const entries = new Map([[key, JSON.stringify(season)]]);
  let writes = 0;
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: id => entries.get(id), setItem: (id, value) => { entries.set(id, value); writes++; } },
  });
  context.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  const view = createSoloSeasonView({ getUser: () => 'test-user' });
  const fixture = { ...game, year: season.year, playerHome: false };
  view.record(fixture, [3, 1]);
  view.record(fixture, [3, 1]);
  const saved = JSON.parse(entries.get(key));
  const played = saved.divisions.A.phases[0].rounds[game.round - 1].find(match => match.home === game.home);
  assert.deepEqual(played.score, [1, 3]);
  assert.equal(writes, 1);
  assert.equal(entries.size, 1);
});
