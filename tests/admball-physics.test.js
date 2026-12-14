import assert from 'node:assert/strict';
import {test} from 'node:test';
import {canKick, fieldMode, PHYSICS, stepMatch} from '../admball/physics.js';
import {driveSoloPlayers} from '../admball/solo-match.js';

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
  const x = -PHYSICS.playerRadius;
  const state = match(x);
  state.ball.x = x + PHYSICS.reach;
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

  state.ball.x = x + PHYSICS.reach - 1;
  state.positions.player.powerCooldown = 0;
  assert.equal(canKick(state, 'player', 'power'), false);
  actions.set('player', {kind: 'power', frames: 1});
  stepMatch(state, mode, idle, actions, () => {});
  assert.equal(state.ball.vx, 0);
  assert.equal(state.positions.player.powerCooldown, 0);
  actions.set('player', {kind: 'shot', frames: 1});
  stepMatch(state, mode, idle, actions, () => {});
  assert.ok(state.ball.vx > 0);
  state.ball.x = x + PHYSICS.reach - 1;
  assert.equal(canKick(state, 'player', 'power'), true);
});

test('IA difícil usa sprint em disputa e faz uma pausa entre arrancadas', () => {
  const players = {
    blue: {uid: 'blue', team: 'blue'},
    red: {uid: 'red', team: 'red', bot: true},
    spectator: {uid: 'spectator', spectator: true},
  };
  const state = {
    positions: {
      blue: {x: -85, y: 0},
      red: {x: 110, y: 0, stamina: 100},
    },
    ball: {x: 0, y: 0, vx: 0, vy: 0},
  };
  const config = {kind: 'solo', difficulty: 'hard'};
  const inputs = new Map();
  const drive = now => driveSoloPlayers({players, state, config}, mode, inputs, () => {}, now);
  drive(0);
  assert.equal(inputs.get('red').sprint, true);
  drive(600);
  assert.equal(inputs.get('red').sprint, false);
  drive(2300);
  assert.equal(inputs.get('red').sprint, true);
  config.difficulty = 'easy';
  inputs.clear();
  drive(0);
  assert.equal(inputs.get('red').sprint, false);
});

test('IA difícil usa power kick em posição de chute e chuta normalmente na saída', () => {
  const players = {red: {uid: 'red', team: 'red', bot: true}};
  const state = {
    positions: {red: {team: 'red', x: 29, y: 0}},
    ball: {x: 0, y: 0, vx: 0, vy: 0},
  };
  const config = {kind: 'solo', difficulty: 'hard'};
  const inputs = new Map();
  const actions = new Map();
  const drive = now => driveSoloPlayers({players, state, config}, mode, inputs, actions.set.bind(actions), now);
  drive(0);
  assert.equal(actions.get('red'), 'power');
  state.kickoffTeam = 'red';
  drive(1);
  assert.equal(actions.get('red'), 'shot');
});

test('IA difícil arranca em chance clara e em recuperação mesmo longe do adversário', () => {
  const players = {
    blue: {uid: 'blue', team: 'blue', bot: true},
    red: {uid: 'red', team: 'red'},
  };
  const state = {
    positions: {blue: {x: 50, y: 0, stamina: 100}, red: {x: -240, y: 0}},
    ball: {x: 280, y: 0, vx: 0, vy: 0},
  };
  const config = {kind: 'solo', difficulty: 'hard'};
  const inputs = new Map();
  const assess = () => {
    inputs.clear();
    driveSoloPlayers({players, state, config}, mode, inputs, () => {}, 0);
    return inputs.get('blue').sprint;
  };
  assert.equal(assess(), true);
  state.ball.x = 0;
  assert.equal(assess(), false);
  state.positions.red.x = 360;
  state.ball.x = -85;
  state.ball.vx = -3;
  assert.equal(assess(), true);
});

function bankKickoff(side = 1) {
  const bounceY = mode.height / 2 - PHYSICS.ballRadius;
  const slope = side * (bounceY + bounceY / PHYSICS.ballBounce) / (mode.width / 2 + PHYSICS.ballRadius);
  const state = match();
  state.ball = {x: 0, y: 0, vx: 0, vy: 0};
  state.positions.player = {team: 'blue', x: -22, y: -22 * slope, vx: 0, vy: 0, stamina: 100, recharge: 0};
  state.kickoffTeam = 'blue';
  return state;
}

test('IA difícil consegue marcar de tabela no tiro de saída com chute normal', () => {
  for (const side of [-1, 1]) {
    const state = bankKickoff(side);
    const players = {player: {uid: 'player', team: 'blue', bot: true}};
    const actions = new Map();
    driveSoloPlayers({state, players, config: {kind: 'solo', difficulty: 'hard'}}, mode, new Map(),
      (uid, kind) => actions.set(uid, {kind, frames: 1}), 0);
    assert.equal(actions.get('player')?.kind, 'shot');
    let bounced = false;
    for (let frame = 0; frame < 165 && !state.goalSide; frame++) {
      stepMatch(state, mode, new Map(), actions, () => {});
      bounced ||= state.ball.vy * side < 0;
    }
    assert.equal(bounced, true);
    assert.equal(state.goalSide, 1);
  }
});

test('IA difícil lê o ângulo na saída e fecha o caminho de um chute de tabela', () => {
  for (const side of [-1, 1]) {
    const state = bankKickoff(side);
    state.positions.red = {team: 'red', x: 106, y: 0, vx: 0, vy: 0, stamina: 100, recharge: 0};
    const players = {player: {uid: 'player', team: 'blue'}, red: {uid: 'red', team: 'red', bot: true}};
    const match = {state, players, config: {kind: 'solo', difficulty: 'hard'}};
    const inputs = new Map();
    const actions = new Map([['player', {kind: 'shot', frames: 1}]]);
    const queue = (uid, kind) => actions.set(uid, {kind, frames: 1});
    driveSoloPlayers(match, mode, inputs, queue, 0);
    assert.equal(inputs.get('red').intercepting, true);
    assert.equal(Math.sign(inputs.get('red').y), side);
    let saved = false;
    for (let frame = 0; frame < 165 && !state.goalSide; frame++) {
      driveSoloPlayers(match, mode, inputs, queue, frame * 1000 / PHYSICS.hz);
      stepMatch(state, mode, inputs, actions, uid => { if (uid === 'red') saved = true; });
    }
    assert.equal(saved, true);
    assert.ok(!state.goalSide || state.goalSide === -1);
  }
});

test('IA difícil mira pelo lado oposto ao movimento do defensor', () => {
  const state = match(260);
  state.ball = {x: 290, y: 0, vx: 0, vy: 0};
  state.positions.red = {team: 'red', x: 395, y: 0, vx: 0, vy: 2};
  const players = {player: {uid: 'player', team: 'blue', bot: true}, red: {uid: 'red', team: 'red'}};
  const scenario = {state, players, config: {kind: 'solo', difficulty: 'hard'}};
  const target = () => {
    const inputs = new Map();
    driveSoloPlayers(scenario, mode, inputs, () => {}, 0);
    return inputs.get('player').goalY;
  };
  assert.ok(target() < 0);
  state.positions.red.vy = -2;
  assert.ok(target() > 0);
  delete state.positions.red;
  assert.equal(target(), 0);
});

test('IA afasta a bola para fora da própria área mesmo chegando por trás', () => {
  const state = match(-275);
  Object.assign(state.positions.player, {stamina: 33, recharge: 0});
  state.ball = {x: -304, y: 0, vx: -6, vy: 0};
  const players = {player: {uid: 'player', team: 'blue', bot: true}};
  const inputs = new Map();
  const actions = new Map();
  driveSoloPlayers({state, players, config: {kind: 'solo', difficulty: 'hard'}}, mode, inputs,
    (uid, kind) => actions.set(uid, {kind, frames: 1}), 0);
  assert.equal(actions.get('player')?.kind, 'pass');
  stepMatch(state, mode, inputs, actions, () => {});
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

test('saída trava a meia-linha inteira e reserva o círculo para o time da bola', () => {
  const radius = PHYSICS.playerRadius;
  for (const [team, side] of [['blue', -1], ['red', 1]]) {
    const opponent = team === 'blue' ? 'red' : 'blue';
    for (const kickoffTeam of [team, opponent]) {
      for (const y of [0, mode.circle + 30, -(mode.circle + 30)]) {
        const state = match(side * (mode.circle + 30), y);
        state.positions.player.team = team;
        state.ball.x = state.ball.y = 0;
        state.kickoffTeam = kickoffTeam;
        const input = new Map([['player', {x: -side, y: 0, sprint: true}]]);
        run(state, 120, input);
        const body = state.positions.player;
        assert.ok(body.x * side >= radius - 1e-8);
        if (y === 0 && team === kickoffTeam) {
          assert.equal(canKick(state, 'player', 'shot'), true);
          stepMatch(state, mode, input, new Map([['player', {kind: 'shot', frames: 1}]]), () => {});
          assert.equal(state.kickoffTeam, null);
          run(state, 60, input);
          assert.ok(body.x * side < 0);
        } else if (team !== kickoffTeam) {
          assert.ok(Math.hypot(body.x, body.y) >= mode.circle + radius - 1e-8);
        }
      }
    }
  }
});
