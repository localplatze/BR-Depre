export const MODES = {
  1: { width: 840, height: 400, goal: 120, circle: 70 },
  2: { width: 960, height: 460, goal: 130, circle: 80 },
  3: { width: 1100, height: 520, goal: 145, circle: 90 },
  4: { width: 1240, height: 580, goal: 160, circle: 100 },
};

export const PHYSICS = {
  hz: 60, playerRadius: 15, ballRadius: 10, postRadius: 8,
  playerInvMass: .5, ballInvMass: 1, margin: 45, netDepth: 40,
  acceleration: .12, maxSpeed: 3.2, playerDrag: .96, ballDrag: .99,
  playerBounce: .5, ballBounce: .85, netBounce: .22,
  sprintFactor: 1.45, drain: 35, recharge: 20, rechargeDelay: .8,
  reach: 36, shot: 8.5, pass: 5.2, power: 12.5, powerRecharge: 15,
  controlRadius: 43, controlMaxBallSpeed: 3.6, controlReleaseFrames: 12,
};

const P = PHYSICS;
export function fieldMode(size) { return MODES[size] || MODES[1]; }

export function canKick(state, uid, kind) {
  const body = state.positions?.[uid];
  const ball = state.ball;
  return Boolean(body && ball && !state.goalSide && !state.countdown
    && (!state.kickoffTeam || body.team === state.kickoffTeam)
    && (kind !== 'power' || (!state.kickoffTeam && !(body.powerCooldown > 0)))
    && Math.hypot(ball.x - body.x, ball.y - body.y) <= P.reach);
}

function collideGoalNet(body, previous, halfX, opening) {
  const radius = P.playerRadius;
  const side = Math.sign(body.x);
  const x = body.x * side;
  const y = Math.abs(body.y);
  const back = halfX + P.netDepth;
  const wasInside = Math.abs(previous.y) <= opening - radius;
  if (x > halfX && wasInside) {
    wall(body, 'y', 'vy', -opening + radius, opening - radius, P.netBounce);
    if (x > back - radius) {
      body.x = side * (back - radius);
      body.vx = -side * Math.abs(body.vx) * P.netBounce;
    }
  } else if (x > halfX && y < opening + radius) {
    body.y = Math.sign(previous.y) * (opening + radius);
    body.vy = Math.sign(previous.y) * Math.abs(body.vy) * P.netBounce;
  }
}

export function kickoff(players, mode, kickoffTeam) {
  const positions = {};
  for (const team of ['blue', 'red']) {
    const side = Object.values(players).filter(player => !player.spectator && player.team === team);
    const direction = team === 'blue' ? 1 : -1;
    const isKicking = team === kickoffTeam;
    side.forEach((player, index) => {
      const lane = (index - (side.length - 1) / 2) * Math.min(48, mode.height / Math.max(3, side.length));
      let x;
      let y;
      if (isKicking && index === 0) {
        // Keep both kickoff players clearly outside the center circle.
        // The kicking player can run onto the ball during the kickoff window.
        x = -direction * (mode.circle + P.playerRadius + 22);
        y = 0;
      } else if (!isKicking && index === 0) {
        // Mirror the kickoff player so neither side crowds the center spot.
        x = -direction * (mode.circle + P.playerRadius + 22);
        y = 0;
      } else {
        const depth = mode.circle + P.playerRadius + 38 + Math.floor(Math.max(0, index - 1) / 2) * 42;
        x = -direction * depth;
        y = lane + (index % 2 ? 18 : -18);
      }
      positions[player.uid] = {
        team,
        x,
        y,
        vx: 0, vy: 0, stamina: 100, recharge: 0, powerCooldown: 0,
      };
    });
  }
  return positions;
}

export function actionDirection(player, ball, input, kind) {
  const passingWithInput = kind === 'pass' && Math.hypot(input.x, input.y) > .05;
  const x = passingWithInput ? input.x : ball.x - player.x;
  const y = passingWithInput ? input.y : ball.y - player.y;
  const length = Math.hypot(x, y);
  return length > .0001 ? { x: x / length, y: y / length } : null;
}

export function kickVelocity(ball, direction, kind) {
  const forward = ball.vx * direction.x + ball.vy * direction.y;
  return {
    x: direction.x * P[kind] + (ball.vx - forward * direction.x) * .18,
    y: direction.y * P[kind] + (ball.vy - forward * direction.y) * .18,
  };
}

function assistBallControl(ball, entries) {
  if (Math.hypot(ball.vx, ball.vy) > P.controlMaxBallSpeed) return;
  let closest = null;
  let distance = P.controlRadius;
  for (const [, body] of entries) {
    const gap = Math.hypot(ball.x - body.x, ball.y - body.y);
    if (gap >= distance) continue;
    closest = body;
    distance = gap;
  }
  const contact = P.playerRadius + P.ballRadius + 1;
  if (!closest || distance <= contact) return;
  const strength = Math.min(.17, (distance - contact) * .022)
    * (1 - (distance - contact) / (P.controlRadius - contact));
  ball.vx += (closest.x - ball.x) / distance * strength;
  ball.vy += (closest.y - ball.y) / distance * strength;
}

function restrictKickoff(body, mode, attacking) {
  const side = body.team === 'blue' ? -1 : 1;
  const radius = P.playerRadius;
  if (body.x * side < radius) {
    body.x = radius * side;
    if (body.vx * side < 0) body.vx = 0;
  }
  if (attacking) return;

  const distance = Math.hypot(body.x, body.y);
  const limit = mode.circle + radius;
  if (distance >= limit) return;
  const nx = body.x / distance;
  const ny = body.y / distance;
  body.x = nx * limit;
  body.y = ny * limit;
  const speed = body.vx * nx + body.vy * ny;
  if (speed < 0) {
    body.vx -= speed * nx;
    body.vy -= speed * ny;
  }
}

function collide(a, b, radius, invA, invB, bounce) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const distance = Math.hypot(dx, dy);
  if (distance >= radius) return false;
  const nx = distance ? dx / distance : 1;
  const ny = distance ? dy / distance : 0;
  const correction = (radius - distance) / (invA + invB);
  a.x -= nx * correction * invA;
  a.y -= ny * correction * invA;
  if (invB) {
    b.x += nx * correction * invB;
    b.y += ny * correction * invB;
  }
  const closing = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (closing < 0) {
    const impulse = -(1 + bounce) * closing / (invA + invB);
    a.vx -= nx * impulse * invA;
    a.vy -= ny * impulse * invA;
    if (invB) {
      b.vx += nx * impulse * invB;
      b.vy += ny * impulse * invB;
    }
  }
  return true;
}

function wall(body, coordinate, velocity, low, high, bounce) {
  if (body[coordinate] < low) {
    body[coordinate] = low;
    if (body[velocity] < 0) body[velocity] *= -bounce;
  } else if (body[coordinate] > high) {
    body[coordinate] = high;
    if (body[velocity] > 0) body[velocity] *= -bounce;
  }
}

function accelerate(body, input) {
  const running = input.sprint && body.stamina > 0;
  if (running) {
    body.stamina = Math.max(0, body.stamina - P.drain / P.hz);
    body.recharge = P.rechargeDelay;
  } else {
    body.recharge = Math.max(0, body.recharge - 1 / P.hz);
    if (body.recharge === 0) body.stamina = Math.min(100, body.stamina + P.recharge / P.hz);
  }
  const boost = running ? P.sprintFactor : 1;
  const drag = P.playerDrag;
  body.vx = body.vx * drag + input.x * P.acceleration * boost;
  body.vy = body.vy * drag + input.y * P.acceleration * boost;
  const speed = Math.hypot(body.vx, body.vy);
  const limit = P.maxSpeed * boost;
  if (speed > limit) {
    body.vx *= limit / speed;
    body.vy *= limit / speed;
  }
}

export function stepMatch(state, mode, inputs, actions, onTouch, onPostHit = () => {}) {
  const halfX = mode.width / 2, halfY = mode.height / 2, opening = mode.goal / 2;
  const { ball, positions } = state;
  const entries = Object.entries(positions);
  const posts = [-halfX, halfX].flatMap(x => [-opening, opening].map(y => ({ x, y, vx: 0, vy: 0 })));
  const idle = { x: 0, y: 0, sprint: false };
  ball.controlLock = Math.max(0, (ball.controlLock || 0) - 1);
  for (const [uid, body] of entries) {
    const input = inputs.get(uid) || idle;
    body.powerCooldown = Math.max(0, (body.powerCooldown || 0) - 1 / P.hz);
    accelerate(body, input);
    const action = actions.get(uid);
    if (action && --action.frames <= 0) actions.delete(uid);
    if (action && canKick(state, uid, action.kind)) {
      const direction = actionDirection(body, ball, input, action.kind);
      if (direction) {
        const velocity = kickVelocity(ball, direction, action.kind);
        ball.vx = velocity.x;
        ball.vy = velocity.y;
        ball.controlLock = P.controlReleaseFrames;
        if (action.kind !== 'pass') { body.vx *= .85; body.vy *= .85; }
        if (action.kind === 'power') body.powerCooldown = P.powerRecharge;
        state.kickoffTeam = null;
        state.coinFace = null;
        actions.delete(uid);
        onTouch(uid);
        continue;
      }
    }
  }
  if (!state.goalSide && !state.kickoffTeam && !ball.controlLock) assistBallControl(ball, entries);
  ball.vx *= P.ballDrag;
  ball.vy *= P.ballDrag;
  const speed = Math.hypot(ball.vx, ball.vy);
  const slices = Math.max(2, Math.ceil(speed / 5));
  const goalBefore = state.goalSide;
  const previous = entries.map(() => ({ y: 0 }));
  for (let step = 0; step < slices; step++) {
    for (let i = 0; i < entries.length; i++) {
      const body = entries[i][1];
      previous[i].y = body.y;
      body.x += body.vx / slices;
      body.y += body.vy / slices;
    }
    ball.x += ball.vx / slices;
    ball.y += ball.vy / slices;
    for (let i = 0; i < entries.length; i++) {
      const [uid, body] = entries[i];
      for (let j = i + 1; j < entries.length; j++) {
        collide(body, entries[j][1], 2 * P.playerRadius, P.playerInvMass, P.playerInvMass, .3);
      }
      for (const post of posts) collide(body, post, P.playerRadius + P.postRadius, P.playerInvMass, 0, P.playerBounce);
      if (!state.goalSide && !state.kickoffTeam
          && collide(ball, body, P.ballRadius + P.playerRadius, P.ballInvMass, P.playerInvMass, .22)) onTouch(uid);
      if (state.kickoffTeam && body.team === state.kickoffTeam) {
        collide(body, ball, P.playerRadius + P.ballRadius, P.playerInvMass, 0, 0);
      }
      const limitX = halfX + P.margin - P.playerRadius, limitY = halfY + P.margin - P.playerRadius;
      wall(body, 'x', 'vx', -limitX, limitX, P.playerBounce);
      wall(body, 'y', 'vy', -limitY, limitY, P.playerBounce);
      collideGoalNet(body, previous[i], halfX, opening);
    }
    if (state.kickoffTeam) {
      for (const [, body] of entries) restrictKickoff(body, mode, body.team === state.kickoffTeam);
    }
    for (const post of posts) {
      const { vx, vy } = ball;
      collide(ball, post, P.ballRadius + P.postRadius, P.ballInvMass, 0, P.ballBounce);
      if (vx !== ball.vx || vy !== ball.vy) onPostHit();
    }
    if (state.goalSide) {
      const back = halfX + P.netDepth - P.ballRadius;
      const front = halfX + P.ballRadius;
      wall(ball, 'x', 'vx', state.goalSide > 0 ? front : -back, state.goalSide > 0 ? back : -front, P.netBounce);
      wall(ball, 'y', 'vy', -opening + P.ballRadius, opening - P.ballRadius, P.netBounce);
    } else {
      if (Math.abs(ball.y) > opening - P.ballRadius) {
        wall(ball, 'x', 'vx', -halfX + P.ballRadius, halfX - P.ballRadius, P.ballBounce);
      }
      wall(ball, 'y', 'vy', -halfY + P.ballRadius, halfY - P.ballRadius, P.ballBounce);
      if (Math.abs(ball.x) >= halfX + P.ballRadius && Math.abs(ball.y) <= opening - P.ballRadius) {
        state.goalSide = Math.sign(ball.x);
      }
    }
  }
  return !goalBefore && state.goalSide ? (state.goalSide > 0 ? 'blue' : 'red') : null;
}
