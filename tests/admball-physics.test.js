import assert from 'node:assert/strict';
import {test} from 'node:test';
import {canKick, fieldMode, PHYSICS, stepMatch} from '../admball/physics.js';

const mode = fieldMode(1);
const halfX = mode.width / 2;
const mouth = mode.goal / 2;
const idle = new Map();

function match(x = 0, y = 0, vx = 0, vy = 0) {
  return {
    positions: { player: { team: 'blue', x, y, vx, vy, stamina: 100 } },
    ball: { x: 350, y: 150, vx: 0, vy: 0 },
  };
}

function run(state, frames, input = idle) {
  for (let i = 0; i < frames; i++) stepMatch(state, mode, input, new Map(), () => {});
}

test('chute exige alcance e saída liberada; power kick também exige recarga', () => {
  const state = match();
  state.ball.x = PHYSICS.reach;
  state.ball.y = 0;
  assert.equal(canKick(state, 'player', 'shot'), true);
  state.positions.player.powerCooldown = 1;
  assert.equal(canKick(state, 'player', 'power'), false);
  state.countdown = 3;
  assert.equal(canKick(state, 'player', 'shot'), false);
  state.countdown = 0;
  state.kickoffTeam = 'red';
  assert.equal(canKick(state, 'player', 'shot'), false);
  state.kickoffTeam = 'blue';
  state.ball.x += 1;
  assert.equal(canKick(state, 'player', 'shot'), false);

  const actions = new Map([['player', {kind: 'shot', frames: 1}]]);
  stepMatch(state, mode, idle, actions, () => {});
  assert.equal(state.ball.vx, 0);
  assert.equal(actions.size, 0);

  state.ball.x = PHYSICS.reach - 1;
  actions.set('player', {kind: 'shot', frames: 1});
  stepMatch(state, mode, idle, actions, () => {});
  assert.ok(state.ball.vx > 0);
});

test('jogador entra pela boca dos dois gols, bate no fundo e sai pela boca', () => {
  for (const side of [-1, 1]) {
    const state = match(side * (halfX - 7), 0, side * 3);
    const body = state.positions.player;
    run(state, 90, new Map([['player', {x: side, y: 0}]]));
    assert.ok(Math.abs(body.x) > halfX);
    assert.ok(Math.abs(body.x) <= halfX + PHYSICS.netDepth - PHYSICS.playerRadius);
    run(state, 90, new Map([['player', {x: -side, y: 0}]]));
    assert.ok(Math.abs(body.x) < halfX);
  }
});

test('redes laterais bloqueiam o jogador por dentro e por fora', () => {
  for (const side of [-1, 1]) {
    for (const edge of [-1, 1]) {
      const x = side * (halfX + 25);
      const inside = match(x, edge * (mouth - 25));
      run(inside, 90, new Map([['player', {x: 0, y: edge}]]));
      assert.ok(Math.abs(inside.positions.player.y) <= mouth - PHYSICS.playerRadius);
      const outside = match(x, edge * (mouth + 25));
      run(outside, 90, new Map([['player', {x: 0, y: -edge}]]));
      assert.ok(Math.abs(outside.positions.player.y) >= mouth + PHYSICS.playerRadius);
    }
  }
});
