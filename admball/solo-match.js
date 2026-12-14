import { actionDirection, canKick, kickVelocity, PHYSICS } from './physics.js';
import { MATCH_FORMATS } from './match-contract.js';

const BOT_LEVELS = {
  easy: { delay: 300, error: 24, speed: .70, lead: .14, burst: 0 },
  medium: { delay: 150, error: 10, speed: .88, lead: .23, burst: 350, reserve: 55, recovery: 2100 },
  hard: { delay: 75, error: 4, speed: 1, lead: .30, burst: 475, reserve: 48, recovery: 1700 },
};

const clamp = (value, limit) => Math.max(-limit, Math.min(value, limit));

function lateralPath(y, slope, distance, wall) {
  const edge = Math.sign(slope) * wall;
  const bounce = slope ? (edge - y) / slope : Infinity;
  return distance <= bounce ? { y: y + slope * distance, bounced: false }
    : { y: edge - slope * PHYSICS.ballBounce * (distance - bounce), bounced: true };
}

function shotPath(ball, vector, goalX, field, guarding = false) {
  if (!vector.x || Math.sign(goalX) !== Math.sign(vector.x)) return null;
  const distance = (goalX - ball.x) * Math.sign(vector.x) + PHYSICS.ballRadius;
  const maxTravel = Math.abs(vector.x) * PHYSICS.ballDrag / (1 - PHYSICS.ballDrag);
  if (distance <= 0 || distance >= maxTravel) return null;
  const slope = vector.y / Math.abs(vector.x);
  const wall = field.height / 2 - PHYSICS.ballRadius;
  const goal = lateralPath(ball.y, slope, distance, wall);
  const entry = lateralPath(ball.y, slope, Math.max(0, distance - 2 * PHYSICS.ballRadius), wall);
  const opening = field.goal / 2 - PHYSICS.ballRadius + (guarding ? PHYSICS.postRadius : -PHYSICS.postRadius);
  if (Math.max(Math.abs(goal.y), Math.abs(entry.y)) >= opening) return null;
  return {
    bounced: goal.bounced,
    distance,
    pointAt: travel => lateralPath(ball.y, slope, travel, wall),
    framesAt: travel => Math.log1p(-travel / maxTravel) / Math.log(PHYSICS.ballDrag),
    sign: Math.sign(vector.x),
  };
}

function findThreat(ball, opponents, positions, defendingKickoff, goalX, field) {
  if (!defendingKickoff) return shotPath(ball, { x: ball.vx, y: ball.vy }, goalX, field, true);
  for (const opponent of opponents) {
    const body = positions[opponent.uid];
    if (Math.hypot(ball.x - body.x, ball.y - body.y) > PHYSICS.reach + 16) continue;
    const aim = actionDirection(body, ball, {}, 'shot');
    const path = aim && shotPath(ball, kickVelocity(ball, aim, 'shot'), goalX, field);
    if (path?.bounced) return path;
  }
  return null;
}

function interceptPoint(ball, path, body, field, kickoff, sprintFrames) {
  const ownGoal = path.sign * field.width / 2;
  const limit = path.distance - 62;
  for (let travel = 24; travel < limit; travel += 20) {
    const x = ball.x + path.sign * travel;
    const { y } = path.pointAt(travel);
    if (kickoff && (x * path.sign < PHYSICS.playerRadius || Math.hypot(x, y) < field.circle + PHYSICS.playerRadius)) continue;
    const frames = Math.max(0, path.framesAt(travel) - 18);
    const speed = PHYSICS.acceleration / (1 - PHYSICS.playerDrag);
    const boost = Math.min(frames, sprintFrames) * speed * (PHYSICS.sprintFactor - 1);
    if (Math.hypot(x - body.x, y - body.y) <= frames * speed + boost) return { x, y };
  }
  if (limit > 0) return { x: ownGoal - path.sign * 52, y: path.pointAt(limit).y };
  return { x: ownGoal - path.sign * 15, y: path.pointAt(0).y };
}

function channelBlocked(ball, targetX, targetY, opponents, positions) {
  const dx = targetX - ball.x, dy = targetY - ball.y;
  const lengthSquared = dx * dx + dy * dy;
  return opponents.some(({ uid }) => {
    const x = positions[uid].x - ball.x, y = positions[uid].y - ball.y;
    const fraction = (x * dx + y * dy) / lengthSquared;
    return fraction > .05 && fraction < 1 && Math.hypot(x - dx * fraction, y - dy * fraction) < PHYSICS.reach;
  });
}

function bankApproach(ball, body, goalX, field, opponents, positions, kickoff) {
  const wall = field.height / 2 - PHYSICS.ballRadius;
  const dx = goalX - ball.x;
  if (Math.abs(dx) < field.width * .23 || !channelBlocked(ball, goalX, 0, opponents, positions)) return null;
  const speed = kickoff || body.powerCooldown > 0 ? PHYSICS.shot : PHYSICS.power;
  const legs = [-wall, wall].map(edge => {
    const dy = edge - ball.y + edge / PHYSICS.ballBounce;
    const x = ball.x + dx * (edge - ball.y) / dy;
    const angle = Math.atan2(dy, dx);
    const behindX = ball.x - Math.cos(angle) * 29;
    const behindY = ball.y - Math.sin(angle) * 29;
    const path = shotPath(ball, { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed }, goalX, field);
    if (!path?.bounced || Math.abs(behindY) > field.height / 2 - PHYSICS.playerRadius ||
        channelBlocked(ball, x, edge, opponents, positions) ||
        channelBlocked({ x, y: edge }, goalX, 0, opponents, positions)) return null;
    return { angle, distance: Math.hypot(body.x - behindX, body.y - behindY) };
  }).filter(Boolean).sort((a, b) => a.distance - b.distance);
  return legs[0]?.angle ?? null;
}

function bankShot(ball, aim, goalX, field, opponents, positions, powerAvailable) {
  for (const kind of powerAvailable ? ['power', 'shot'] : ['shot']) {
    const vector = kickVelocity(ball, aim, kind);
    const path = shotPath(ball, vector, goalX, field);
    if (!path?.bounced) continue;
    const edge = Math.sign(vector.y) * (field.height / 2 - PHYSICS.ballRadius);
    const x = ball.x + vector.x * (edge - ball.y) / vector.y;
    if (!channelBlocked(ball, x, edge, opponents, positions) &&
        !channelBlocked({ x, y: edge }, goalX, path.pointAt(path.distance).y, opponents, positions)) return kind;
  }
  return null;
}

function directTarget(ball, goalX, field, opponents, positions, previous) {
  const dx = goalX - ball.x;
  const spread = (field.goal / 2 - PHYSICS.ballRadius - PHYSICS.postRadius) * .72;
  let best = 0, bestScore = -Infinity;
  for (const y of [0, -spread, spread]) {
    let score = Math.abs(y) ? -5 : 0;
    if (y === previous) score += 3;
    for (const { uid } of opponents) {
      const body = positions[uid];
      const fraction = (body.x - ball.x) / dx;
      if (fraction <= 0 || fraction > 1.08) continue;
      const frames = Math.min(22, Math.abs(body.x - ball.x) / PHYSICS.shot);
      const ahead = Math.max(0, Math.min(1, fraction + (body.vx || 0) * frames / dx));
      const defendedY = body.y + (body.vy || 0) * frames;
      const laneY = ball.y + (y - ball.y) * ahead;
      score -= Math.max(0, 66 - Math.abs(defendedY - laneY));
    }
    if (score > bestScore) { bestScore = score; best = y; }
  }
  return best;
}

export function soloRoster(player, config) {
  const players = { [player.uid]: { ...player, team: 'blue', spectator: false } };
  return fillBotSlots(players, config.teamSize);
}

export function fillBotSlots(players, teamSize) {
  const roster = { ...players };
  for (const team of ['blue', 'red']) {
    const firstSlot = Object.values(players).filter(player => player.team === team && !player.spectator).length;
    for (let slot = firstSlot; slot < teamSize; slot++) {
      const uid = `solo-${team}-${slot}`;
      roster[uid] = {
        uid, team, bot: true, slot, name: `${team === 'blue' ? 'Azul' : 'Vermelho'} ${slot + 1}`,
      };
    }
  }
  return roster;
}

export function driveSoloPlayers(match, field, inputs, queueAction, now) {
  const { state, config } = match;
  if (state.goalSide) return;
  const { ball, positions } = state;
  const sides = { blue: [], red: [] };
  for (const player of Object.values(match.players)) {
    if (!player.spectator && positions[player.uid]) sides[player.team].push(player);
  }
  const halfX = field.width / 2;
  const halfY = field.height / 2;
  const ownHalfThreat = field.width * .18;

  for (const [team, players] of Object.entries(sides)) {
    if (!players.length) continue;
    const direction = team === 'blue' ? 1 : -1;
    const level = config.kind === 'solo' && team === 'blue' ? 'hard' : config.difficulty ?? 'medium';
    const skill = BOT_LEVELS[level];
    const opponents = sides[team === 'blue' ? 'red' : 'blue'];
    const kickoffTeam = state.kickoffTeam || null;
    const defendingKickoff = kickoffTeam && kickoffTeam !== team;
    const goalX = direction * halfX;
    // Velocities are in units per physics frame. Predict a short, reachable interception.
    const lead = skill.lead * PHYSICS.hz;
    const ballX = clamp(ball.x + ball.vx * lead, halfX - PHYSICS.ballRadius);
    const wall = halfY - PHYSICS.ballRadius;
    const ballY = level === 'easy' ? clamp(ball.y + ball.vy * lead, wall)
      : lateralPath(ball.y, ball.vy, lead, wall).y;
    const distanceTo = (player, x, y) => Math.hypot(positions[player.uid].x - x, positions[player.uid].y - y);
    const chaseCost = player => distanceTo(player, ballX, ballY)
      + (kickoffTeam ? 0 : Math.max(0, (positions[player.uid].x - ballX) * direction) * .4);
    const chaser = players.reduce((best, player) => chaseCost(player) < chaseCost(best) ? player : best);
    const opponentDistance = Math.min(...opponents.map(player => distanceTo(player, ballX, ballY)));
    const defending = ballX * direction < -ownHalfThreat;
    const support = players.filter(player => player !== chaser);
    const cover = support.reduce((best, player) =>
      !best || distanceTo(player, -goalX, 0) < distanceTo(best, -goalX, 0) ? player : best, null);
    const outlets = support.filter(player => player !== cover);
    const threat = level !== 'easy' && (!kickoffTeam || defendingKickoff)
      ? findThreat(ball, opponents, positions, defendingKickoff, -goalX, field) : null;
    const interceptor = threat && players.filter(player => player.bot).reduce((best, player) =>
      !best || distanceTo(player, -goalX, 0) < distanceTo(best, -goalX, 0) ? player : best, null);

    for (const player of players) {
      if (!player.bot) continue;
      const previous = inputs.get(player.uid);
      const chasing = player === chaser && !defendingKickoff;
      const intercepting = player === interceptor;
      if (previous && previous.chasing === chasing && previous.kickoffTeam === kickoffTeam
          && previous.intercepting === intercepting
          && now - previous.time < skill.delay && (!previous.sprint || now < previous.sprintUntil)) continue;
      const body = positions[player.uid];
      const saveBurst = level === 'hard' ? 1100 : 850;
      const goalY = level !== 'easy' && chasing && !intercepting
        ? directTarget(ball, goalX, field, opponents, positions, previous?.goalY) : 0;
      const bank = level === 'hard' && chasing && !intercepting && !defending
          && channelBlocked(ball, goalX, goalY, opponents, positions)
        ? bankApproach({ x: ballX, y: ballY }, body, goalX, field, opponents, positions, kickoffTeam) : null;
      const approach = bank ?? Math.atan2(goalY - ballY, goalX - ballX);
      const chaseDistance = distanceTo(player, ballX, ballY);
      const goingAround = (body.x - ballX) * direction > 4 && chaseDistance < 85;
      let targetX, targetY;
      const stamina = body.stamina ?? 100;
      const emergency = intercepting && !previous?.intercepting;
      const sprintReserve = intercepting ? 18 : skill.reserve;
      if (intercepting) {
        const budget = stamina > sprintReserve
          ? (emergency || now >= (previous?.sprintReady ?? 0) ? saveBurst : Math.max(0, (previous?.sprintUntil ?? 0) - now))
          : 0;
        ({ x: targetX, y: targetY } = interceptPoint(ball, threat, body, field, defendingKickoff, budget * PHYSICS.hz / 1000));
        const trailing = !kickoffTeam && (ball.x - body.x) * threat.sign > 0;
        if (trailing && chaseDistance < 82 && Math.abs(body.y - ball.y) < 32) {
          targetY = ball.y + (body.y < ball.y ? -38 : 38);
        }
      } else if (chasing) {
        targetX = ballX - Math.cos(approach) * 29;
        targetY = ballY - Math.sin(approach) * 29;
        if (goingAround) targetY += body.y < ballY ? -40 : 40;
      } else if (defendingKickoff && player === chaser) {
        targetX = -direction * (field.circle + PHYSICS.playerRadius + 8);
        targetY = 0;
      } else if (player === cover && (defending || players.length > 2 || kickoffTeam)) {
        targetX = -goalX + direction * Math.max(68, Math.abs(ballX + goalX) * .37);
        targetY = ballY * .54;
      } else {
        const lane = outlets.length > 1 ? (outlets.indexOf(player) === 0 ? -1 : 1)
          : ballY > 0 ? -1 : 1;
        targetX = ballX + direction * field.width * (defending ? -.12 : .14);
        targetY = lane * halfY * .55 + ballY * .22;
      }
      if (kickoffTeam && !chasing) targetX = -direction * Math.max(field.circle + 25, -targetX * direction);
      const error = (Math.random() - .5) * skill.error;
      const dx = clamp(targetX, halfX - 16) - body.x;
      const dy = clamp(targetY + error, halfY - 16) - body.y;
      const distance = Math.hypot(dx, dy);
      const scale = skill.speed / Math.max(24, distance);
      const contested = opponentDistance < chaseDistance + 65 && opponentDistance > chaseDistance * .55;
      const ballHeadingHome = ball.vx * direction < -1.5 && ballX * direction < 0;
      const recovering = (defending || ballHeadingHome) && dx * direction < -55;
      const clearChance = ballX * direction > halfX * .30 && Math.abs(ballY) < halfY * .72
        && (ballX - body.x) * direction > 0 && ball.vx * direction >= -1
        && opponentDistance > chaseDistance + 45;
      const urgent = intercepting || (chasing ? contested || recovering || clearChance
        : player === cover && recovering);
      let sprintUntil = previous?.sprintUntil ?? 0;
      let sprintReady = previous?.sprintReady ?? 0;
      const canSprint = skill.burst && (!kickoffTeam || intercepting) && distance > (intercepting ? 34 : 54) && stamina > sprintReserve;
      if (canSprint && urgent && (emergency || now >= sprintReady)) {
        sprintUntil = now + (intercepting ? saveBurst : skill.burst);
        sprintReady = sprintUntil + skill.recovery;
      }
      const sprint = Boolean(canSprint && urgent && now < sprintUntil);
      const input = { x: dx * scale, y: dy * scale, sprint, sprintUntil, sprintReady, time: now, chasing, kickoffTeam, intercepting, goalY };
      inputs.set(player.uid, input);

      if ((chasing || intercepting) && canKick(state, player.uid, 'shot')) {
        const shotDirection = actionDirection(body, ball, {}, 'shot');
        const powerAvailable = canKick(state, player.uid, 'power');
        if (intercepting && shotDirection && shotDirection.x * direction < .45) {
          // A directional pass clears upfield even if the defender is behind the ball.
          input.x = direction;
          input.y = Math.sign(ball.y) * .45;
          input.sprint = false;
          queueAction(player.uid, 'pass');
          continue;
        }
        const directPath = level !== 'easy' && shotDirection
          && shotPath(ball, kickVelocity(ball, shotDirection, powerAvailable ? 'power' : 'shot'), goalX, field);
        const reboundShot = level !== 'easy' && !defending && !intercepting && shotDirection
          && (!directPath || directPath.bounced)
          ? bankShot(ball, shotDirection, goalX, field, opponents, positions, powerAvailable) : null;
        if (reboundShot) {
          queueAction(player.uid, reboundShot);
          continue;
        }
        const shotX = ball.x - body.x;
        const shotY = ball.y - body.y;
        const aim = Math.atan2(goalY - ball.y, goalX - ball.x);
        const offset = Math.atan2(shotY, shotX) - aim;
        const angle = Math.abs(Math.atan2(Math.sin(offset), Math.cos(offset)));
        const directScoringLane = directPath && !directPath.bounced
          && Math.abs(directPath.pointAt(directPath.distance).y - goalY) < field.goal * .28;
        const aligned = directScoringLane || angle < (level === 'easy' ? .26 : .22);
        const clearing = intercepting || (defending && opponentDistance < 95 && shotX * direction > Math.abs(shotY));
        if (shotX * direction > 0 && (aligned || clearing)) {
          const goalDistance = Math.hypot(goalX - ball.x, ball.y);
          const onTarget = Math.abs(ball.y + shotY * (goalX - ball.x) / shotX) < field.goal / 2 - PHYSICS.ballRadius;
          const powerRange = field.width * (level === 'hard' ? .90 : level === 'medium' ? .74 : .48);
          const choosePower = (onTarget || (level === 'hard' && aligned && goalDistance < field.width * .55))
            && goalDistance < powerRange && (goalDistance > field.width * .11 || opponentDistance < 85)
            && powerAvailable;
          queueAction(player.uid, choosePower ? 'power' : 'shot');
        }
      }
    }
  }
}

export function footballMatchEnded(state, format, allowDraw = false) {
  const rules = MATCH_FORMATS[format];
  if (rules.goalTarget && Math.max(...state.score) >= rules.goalTarget) return true;
  if (state.overtime && state.score[0] !== state.score[1]) return true;
  if (state.clock > 0) return false;
  if (!allowDraw && format === 'classic' && state.score[0] === state.score[1] && !state.overtime) {
    state.overtime = true;
    state.clock = rules.overtimeSeconds;
    return false;
  }
  return true;
}
