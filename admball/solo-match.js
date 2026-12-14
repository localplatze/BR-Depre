import { canKick, PHYSICS } from './physics.js';
import { MATCH_FORMATS } from './match-contract.js';

const BOT_LEVELS = {
  easy: { delay: 300, error: 24, speed: .70, lead: .14, burst: 0 },
  medium: { delay: 150, error: 10, speed: .88, lead: .23, burst: 350, reserve: 55, recovery: 2100 },
  hard: { delay: 75, error: 4, speed: 1, lead: .30, burst: 475, reserve: 48, recovery: 1700 },
};

const clamp = (value, limit) => Math.max(-limit, Math.min(value, limit));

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
    const ballY = clamp(ball.y + ball.vy * lead, halfY - PHYSICS.ballRadius);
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

    for (const player of players) {
      if (!player.bot) continue;
      const previous = inputs.get(player.uid);
      const chasing = player === chaser && !defendingKickoff;
      if (previous && previous.chasing === chasing && previous.kickoffTeam === kickoffTeam
          && now - previous.time < skill.delay && (!previous.sprint || now < previous.sprintUntil)) continue;
      const body = positions[player.uid];
      const approach = Math.atan2(-ballY, goalX - ballX);
      const chaseDistance = distanceTo(player, ballX, ballY);
      const goingAround = (body.x - ballX) * direction > 4 && chaseDistance < 85;
      let targetX, targetY;
      if (chasing) {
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
      const urgent = chasing ? contested || recovering || clearChance
        : player === cover && recovering;
      let sprintUntil = previous?.sprintUntil ?? 0;
      let sprintReady = previous?.sprintReady ?? 0;
      const canSprint = skill.burst && !kickoffTeam && distance > 54 && (body.stamina ?? 100) > skill.reserve;
      if (canSprint && urgent && now >= sprintReady) {
        sprintUntil = now + skill.burst;
        sprintReady = sprintUntil + skill.recovery;
      }
      const sprint = Boolean(canSprint && urgent && now < sprintUntil);
      inputs.set(player.uid, { x: dx * scale, y: dy * scale, sprint, sprintUntil, sprintReady, time: now, chasing, kickoffTeam });

      if (chasing && canKick(state, player.uid, 'shot')) {
        const shotX = ball.x - body.x;
        const shotY = ball.y - body.y;
        const aim = Math.atan2(-ball.y, goalX - ball.x);
        const offset = Math.atan2(shotY, shotX) - aim;
        const angle = Math.abs(Math.atan2(Math.sin(offset), Math.cos(offset)));
        const aligned = angle < (level === 'easy' ? .26 : .33);
        const clearing = defending && opponentDistance < 95 && shotX * direction > Math.abs(shotY);
        if (shotX * direction > 0 && (aligned || clearing)) {
          const goalDistance = Math.hypot(goalX - ball.x, ball.y);
          const onTarget = Math.abs(ball.y + shotY * (goalX - ball.x) / shotX) < field.goal / 2 - PHYSICS.ballRadius;
          const powerRange = field.width * (level === 'hard' ? .90 : level === 'medium' ? .74 : .48);
          const choosePower = (onTarget || (level === 'hard' && aligned && goalDistance < field.width * .55))
            && goalDistance < powerRange && (goalDistance > field.width * .11 || opponentDistance < 85)
            && canKick(state, player.uid, 'power');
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
