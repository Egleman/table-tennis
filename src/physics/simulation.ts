import {
  BALL_RADIUS,
  NET_HEIGHT,
  NET_OVERHANG,
  RUBBERS,
  TABLE_HALF_LENGTH,
  TABLE_HALF_WIDTH,
  GRAVITY, SERVE_TOSS_DURATION, resolveHollowSphereImpact, racketImpact,
} from './impact';
export { SERVE_TOSS_DURATION };
import type {
  FanTrajectory,
  MakeSpinConfig,
  ReceiverConfig,
  ReturnOutcome,
  ServePreset,
  SimSample,
  SimulationResult,
  TrajectoryPhase,
  Vec3,
} from './types';

// TT3D (CVPRW 2025), §5.1, eq. 6. SI force coefficients divided by
// mass. Drag opposes flight, while the lift is perpendicular to velocity.
const BALL_MASS = .0027;
const DRAG_FACTOR = 3.8e-4 / BALL_MASS;
const MAGNUS_FACTOR = 4.86e-6 / BALL_MASS;
const SPIN_AIR_DECAY = .14;

const DEG2RAD = Math.PI / 180;

function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}
function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}
function scale(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}
function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}
function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}
function len(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z);
}

/**
 * Compute receiver racket face normal pointing from receiver toward opponent (-Z base).
 * pitchDeg > 0: opens racket upward (+Y)
 * yawDeg > 0: aims racket toward receiver's right (+X)
 */
export function getRacketNormal(pitchDeg: number, yawDeg: number): Vec3 {
  const p = pitchDeg * DEG2RAD;
  const y = yawDeg * DEG2RAD;
  return {
    x: Math.cos(p) * Math.sin(y),
    y: Math.sin(p),
    z: -Math.cos(p) * Math.cos(y),
  };
}

function isOnTable(x: number, z: number): boolean {
  return Math.abs(x) <= TABLE_HALF_WIDTH && Math.abs(z) <= TABLE_HALF_LENGTH;
}

function computeAirAcc(vel: Vec3, spin: Vec3): Vec3 {
  const speed = len(vel);
  const drag = scale(vel, -DRAG_FACTOR * speed);
  const magnus = scale(cross(spin, vel), MAGNUS_FACTOR);
  return {
    x: drag.x + magnus.x,
    y: -GRAVITY + drag.y + magnus.y,
    z: drag.z + magnus.z,
  };
}

/** 4th-order Runge-Kutta (RK4) integration for aerodynamic flight */
function stepAir(pos: Vec3, vel: Vec3, spin: Vec3, dt: number): { pos: Vec3; vel: Vec3; spin: Vec3 } {
  const a1 = computeAirAcc(vel, spin);
  const v2 = add(vel, scale(a1, 0.5 * dt));
  const halfSpin = scale(spin, Math.exp(-SPIN_AIR_DECAY * dt / 2));
  const a2 = computeAirAcc(v2, halfSpin);
  const v3 = add(vel, scale(a2, 0.5 * dt));
  const a3 = computeAirAcc(v3, halfSpin);
  const v4 = add(vel, scale(a3, dt));
  const nextSpin = scale(spin, Math.exp(-SPIN_AIR_DECAY * dt));
  const a4 = computeAirAcc(v4, nextSpin);

  const nextVel: Vec3 = {
    x: vel.x + (dt / 6) * (a1.x + 2 * a2.x + 2 * a3.x + a4.x),
    y: vel.y + (dt / 6) * (a1.y + 2 * a2.y + 2 * a3.y + a4.y),
    z: vel.z + (dt / 6) * (a1.z + 2 * a2.z + 2 * a3.z + a4.z),
  };
  const nextPos: Vec3 = {
    x: pos.x + (dt / 6) * (vel.x + 2 * v2.x + 2 * v3.x + v4.x),
    y: pos.y + (dt / 6) * (vel.y + 2 * v2.y + 2 * v3.y + v4.y),
    z: pos.z + (dt / 6) * (vel.z + 2 * v2.z + 2 * v3.z + v4.z),
  };

  return { pos: nextPos, vel: nextVel, spin: nextSpin };
}

// Inaba et al. (2017), doi:10.1515/hukin-2017-0004, Fig. 1.
// Plastic ball regressions use km/h. Extend the planar fit to the magnitude
// of slip on the table. Bound extrapolation outside normal stroke speeds.
export function bounceOnTable(vel: Vec3, spin: Vec3) {
  const approach = Math.abs(vel.y) * 3.6;
  const slip = Math.hypot(vel.x + BALL_RADIUS * spin.z, vel.z - BALL_RADIUS * spin.x) * 3.6;
  const restitution = Math.min(.98, Math.max(.70, 1.0002 - .0058 * approach));
  const friction = .2526 + .0011 * Math.min(110, slip);
  const res = resolveHollowSphereImpact(
    vel, spin, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 0 }, restitution, friction, 0
  );
  return { vel: res.velAfter, spin: res.spinAfter };
}

// End a substep on the first boundary, then integrate the remainder with
// the post-impact velocity. A crossing outside the table is a miss.
function flightStep(pos: Vec3, vel: Vec3, spin: Vec3, dt: number) {
  const next = stepAir(pos, vel, spin, dt);
  const plane = pos.y > BALL_RADIUS && next.pos.y <= BALL_RADIUS;
  const crossing = pos.z * next.pos.z < 0 || (pos.z !== 0 && next.pos.z === 0);
  if (!plane && !crossing) return { ...next, elapsed: dt, net: false, plane: false };

  const netFrac = crossing ? pos.z / (pos.z - next.pos.z) : Infinity;
  const tableFrac = plane ? (pos.y - BALL_RADIUS) / (pos.y - next.pos.y) : Infinity;
  const elapsed = dt * Math.min(netFrac, tableFrac);
  const at = stepAir(pos, vel, spin, elapsed);
  if (netFrac < tableFrac) {
    at.pos.z = 0;
    const net = Math.abs(at.pos.x) <= TABLE_HALF_WIDTH + NET_OVERHANG
      && at.pos.y < NET_HEIGHT + BALL_RADIUS;
    return { ...at, elapsed, net, plane: false };
  }
  at.pos.y = BALL_RADIUS;
  return { ...at, elapsed, net: false, plane: true };
}

export function hitReceiverRacket(
  vel: Vec3,
  spin: Vec3,
  config: ReceiverConfig
): { velAfter: Vec3; spinAfter: Vec3; normal: Vec3; spinDeflection: Vec3 } {
  const rubber = RUBBERS[config.rubber];
  const n = getRacketNormal(config.pitchDeg, config.yawDeg);
  const yawRad = config.yawDeg * DEG2RAD;

  // Racket swing velocity
  const vRacket: Vec3 = {
    x: Math.sin(yawRad) * config.forwardSpeed,
    y: config.verticalBrush,
    z: -Math.cos(yawRad) * config.forwardSpeed,
  };

  const res = racketImpact(vel, spin, n, vRacket, rubber);

  return {
    velAfter: res.velAfter,
    spinAfter: res.spinAfter,
    normal: n,
    spinDeflection: res.spinImpulse,
  };
}

function buildExplanation(
  outcome: ReturnOutcome,
  serve: ServePreset,
  config: ReceiverConfig,
  landingPos: Vec3 | null,
  spinDeflection: Vec3 | null,
  velAfterY: number | null,
  lang: 'ru' | 'en' = 'ru'
): string {
  const rubber = RUBBERS[config.rubber];
  const lateral = spinDeflection && Math.abs(spinDeflection.x) > .45
    && Math.abs(spinDeflection.x) > Math.abs(spinDeflection.y);
  if (lang === 'en') {
    const rubberNamesEn: Record<string, string> = {
      inverted: 'Inverted',
      short_pips: 'Short Pips',
      long_pips: 'Long Pips',
      antispin: 'Antispin',
    };
    const rName = rubberNamesEn[config.rubber] ?? rubber.shortName;
    const spinNote =
      !lateral && spinDeflection && Math.abs(spinDeflection.y) > 0.45
        ? spinDeflection.y < 0
          ? 'Backspin pulled the ball down toward the net.'
          : 'Topspin kicked the ball upward.'
        : spinDeflection && Math.abs(spinDeflection.x) > 0.45
          ? spinDeflection.x < 0
            ? 'Sidespin deflected the ball to the left.'
            : 'Sidespin deflected the ball to the right.'
          : '';

    switch (outcome) {
      case 'in': {
        if (velAfterY !== null && velAfterY > 2.8) {
          return `Landed in, but popped up too high (easy smash for opponent). ${spinNote} Close your racket slightly more.`.trim();
        }
        const depth = landingPos
          ? landingPos.z > -0.6
            ? 'short near the net'
            : landingPos.z > -1.05
              ? 'mid-table'
              : 'deep near the endline'
          : 'on the table';
        return `Great return! Ball landed ${depth} (${rName}). ${spinNote}`.trim();
      }
      case 'net':
        return `Ball hit the net. ${spinNote} Open your racket more (increase Pitch) or add forward speed.`;
      case 'long':
        return `Ball flew long off the endline! ${spinNote} Close your racket (decrease Pitch) or reduce forward speed.`;
      case 'wide_left':
        return `Ball went wide left. ${spinNote} Turn your racket right (increase Yaw).`;
      case 'wide_right':
        return `Ball went wide right. ${spinNote} Turn your racket left (decrease Yaw).`;
      case 'short':
        return `Ball fell short on your side. Open the blade angle or add forward stroke speed.`;
    }
  }

  const spinNote =
    !lateral && spinDeflection && Math.abs(spinDeflection.y) > 0.45
      ? spinDeflection.y < 0
        ? 'Нижнее вращение потянуло мяч вниз к сетке.'
        : 'Верхнее вращение подбросило мяч вверх.'
      : spinDeflection && Math.abs(spinDeflection.x) > 0.45
        ? spinDeflection.x < 0
          ? 'Боковое вращение отбросило мяч влево.'
          : 'Боковое вращение отбросило мяч вправо.'
        : '';

  switch (outcome) {
    case 'in': {
      if (velAfterY !== null && velAfterY > 2.8) {
        return `Попал в стол, но мяч сильно завышен («свечка» — соперник легко пробьёт навылет). ${spinNote} Закройте ракетку чуть сильнее.`.trim();
      }
      const depth = landingPos
        ? landingPos.z > -0.6
          ? 'коротко под сетку'
          : landingPos.z > -1.05
            ? 'в середину стола'
            : 'глубоко под заднюю линию'
        : 'в стол';
      return `Отличный приём! Мяч попал ${depth} (${rubber.shortName}). ${spinNote}`.trim();
    }
    case 'net':
      return `Мяч попал в сетку. ${spinNote} Попробуйте сильнее открыть ракетку (увеличить «Наклон») или добавить движение вперёд.`;
    case 'long':
      return `Перелёт за заднюю линию стола! ${spinNote} Закройте ракетку (уменьшите «Наклон») или уменьшите силу удара.`;
    case 'wide_left':
      return `Мяч улетел влево мимо стола. ${spinNote} Поверните ракетку вправо (ползунок «Поворот» в плюс).`;
    case 'wide_right':
      return `Мяч улетел вправо мимо стола. ${spinNote} Поверните ракетку влево (ползунок «Поворот» в минус).`;
    case 'short':
      return `Мяч не долетел до сетки и упал на вашей стороне. Откройте ракетку или добавьте движение вперёд.`;
  }
}

export const MAKE_SPIN_TOSS_DURATION = .4;


// Height above the release point for the opponent's vertical free flight.
export function tossRise(t: number): number {
  return Math.max(0, .5 * GRAVITY * t * (SERVE_TOSS_DURATION - t));
}

export const CONTACT_DWELL_DURATION = .0015;

function smoothstep01(u: number): number {
  const c = Math.max(0, Math.min(1, u));
  return c * c * (3 - 2 * c);
}

function lerpVec(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

/**
 * Simulate a reference flight with identical initial position & velocity but ZERO spin
 * so the user can visually see how much Magnus curves the ball and alters the bounce.
 */
function simulateNoSpinReference(startPos: Vec3, startVel: Vec3, maxDur = 1.6): Vec3[] {
  const pts: Vec3[] = [{ ...startPos }];
  let pos = { ...startPos };
  let vel = { ...startVel };
  let zeroSpin: Vec3 = { x: 0, y: 0, z: 0 };
  const dt = 0.004;
  let bouncedFar = false;
  let postFar = 0;

  for (let t = 0; t < maxDur; t += dt) {
    const next = flightStep(pos, vel, zeroSpin, dt);
    if (next.net) break;
    zeroSpin = next.spin;
    pos = next.pos;
    vel = next.vel;

    if (next.plane && isOnTable(pos.x, pos.z)) {
      pos.y = BALL_RADIUS;
      const b = bounceOnTable(vel, zeroSpin);
      vel = b.vel;
      zeroSpin = b.spin;
      if (pos.z < 0) bouncedFar = true;
    }

    pts.push({ ...pos });
    if (bouncedFar) {
      postFar += dt;
      if (postFar > 0.30) break;
    }
    if (pos.y < -0.25 || pos.z < -TABLE_HALF_LENGTH - 0.9 || Math.abs(pos.x) > TABLE_HALF_WIDTH + 0.9) {
      break;
    }
  }
  return pts;
}

export function simulateServeAndReturn(
  serve: ServePreset,
  config: ReceiverConfig,
  options?: { dt?: number; recordEvery?: number; skipToss?: boolean; omitSidespinAtReturn?: boolean; lang?: 'ru' | 'en' }
): SimulationResult {
  const dt = options?.dt ?? 0.002;
  const recordEvery = options?.recordEvery ?? 2; // sample every 4 ms
  const serveDwell = CONTACT_DWELL_DURATION;
  const tossDur = options?.skipToss ? 0 : SERVE_TOSS_DURATION;

  let pos: Vec3 = { ...serve.startPos };
  let vel: Vec3 = { ...serve.startVel };
  let spin: Vec3 = { ...serve.startSpin };
  let phase: TrajectoryPhase = 'serve_flight_1';

  const samples: SimSample[] = [];
  const events: SimulationResult['events'] = {
    serveHitTime: tossDur,
    serverBounceTime: null,
    receiverBounceTime: null,
    contactTime: null,
    returnBounceTime: null,
    netHitTime: null,
  };

  let contact: SimulationResult['contact'] = null;
  let outcome: ReturnOutcome = 'short';
  let landingPos: Vec3 | null = null;

  let spinAngle = 0;

  // Record realistic vertical toss phase (0 .. tossDur) + smooth rubber-on-ball dwell (tossDur .. tossDur + dwell)
  if (tossDur > 0) {
    const tossEnd = tossDur;
    const tossSteps = 44;
    for (let i = 0; i < tossSteps; i++) {
      const u = i / tossSteps;
      const ts = u * tossEnd;
      const y = serve.startPos.y + tossRise(ts);
      const vy = GRAVITY * (.5 * tossEnd - ts);
      samples.push({
        t: ts,
        pos: { x: serve.startPos.x, y, z: serve.startPos.z },
        vel: { x: 0, y: vy, z: 0 },
        spin: { x: 0, y: 0, z: 0 },
        spinAngle: 0,
        phase: 'serve_toss',
      });
    }

  }
  {
    const tossEnd = tossDur;
    // Integrate the brief compression phase from the actual falling velocity.
    const dwellSteps = 20;
    const dwellDt = serveDwell / dwellSteps;
    const vIn: Vec3 = { x: 0, y: -.5 * GRAVITY * SERVE_TOSS_DURATION, z: 0 };
    const sIn: Vec3 = { x: 0, y: 0, z: 0 };
    let dPos: Vec3 = { ...serve.startPos };
    for (let i = 0; i <= dwellSteps; i++) {
      const u = i / dwellSteps;
      const e = smoothstep01(u);
      const dVel = lerpVec(vIn, serve.startVel, e);
      const dSpin = lerpVec(sIn, serve.startSpin, e);
      samples.push({
        t: tossEnd + i * dwellDt,
        pos: { ...dPos },
        vel: dVel,
        spin: dSpin,
        spinAngle,
        phase: 'serve_dwell',
      });
      if (i === dwellSteps) break;
      dPos = add(dPos, scale(dVel, dwellDt));
      spinAngle += len(dSpin) * dwellDt;
    }
    pos = { ...dPos };
  }

  let t = tossDur + serveDwell;
  let step = 0;
  const maxTime = tossDur + 2.4;
  let postBounceTime = 0;

  samples.push({ t, pos: { ...pos }, vel: { ...vel }, spin: { ...spin }, spinAngle, phase });

  while (t < maxTime) {
    const before = pos;
    const bounceTime = events.receiverBounceTime;
    const receiving = phase === 'serve_after_bounce' && bounceTime !== null;
    const wait = receiving ? bounceTime + .095 - t : 0;
    let next = flightStep(pos, vel, spin, wait > 1e-9 ? Math.min(wait, dt) : dt);
    // Locate the first depth or near-apex crossing inside the step.
    if (receiving && wait <= 1e-9) {
      const byDepth = pos.z < serve.contactZ && next.pos.z >= serve.contactZ
        ? (serve.contactZ - pos.z) / (next.pos.z - pos.z) : 1;
      const byHeight = vel.y > .25 && next.vel.y <= .25
        ? (vel.y - .25) / (vel.y - next.vel.y) : 1;
      const fraction = Math.min(byDepth, byHeight);
      if (fraction < 1) next = flightStep(pos, vel, spin, fraction * next.elapsed);
    }
    pos = next.pos;
    vel = next.vel;
    spin = next.spin;
    spinAngle += len(spin) * next.elapsed;
    t += next.elapsed;
    step++;

    if (next.net && phase !== 'return_after_bounce') {
      events.netHitTime = t;
      outcome = 'net';
      pos.z = Math.sign(before.z) * BALL_RADIUS;
      samples.push({ t, pos, vel, spin, spinAngle, phase: 'ended' });
      break;
    }

    if (next.plane && !contact && (!isOnTable(pos.x, pos.z)
      || (phase === 'serve_flight_1' ? pos.z >= 0 : phase !== 'serve_flight_2' || pos.z <= 0))) {
      landingPos = { ...pos };
      samples.push({ t, pos, vel, spin, spinAngle, phase: 'ended' });
      break;
    }

    if (next.plane && isOnTable(pos.x, pos.z)) {
      const bounced = bounceOnTable(vel, spin);
      vel = bounced.vel;
      spin = bounced.spin;

      if (phase === 'serve_flight_1' && pos.z < 0) {
        events.serverBounceTime = t;
        phase = 'serve_flight_2';
      } else if (phase === 'serve_flight_2' && pos.z > 0) {
        events.receiverBounceTime = t;
        phase = 'serve_after_bounce';
      } else if (phase === 'return_flight') {
        if (pos.z < 0) {
          events.returnBounceTime = t;
          landingPos = { ...pos };
          outcome = 'in';
          phase = 'return_after_bounce';
        } else {
          // Bounced on receiver's own side!
          outcome = 'short';
          landingPos = { ...pos };
          samples.push({ t, pos: { ...pos }, vel: { ...vel }, spin: { ...spin }, spinAngle, phase: 'ended' });
          break;
        }
      }
    }

    // Check receiver racket contact: wait at least 0.09s after receiver bounce so ball rises cleanly above table
    if (
      phase === 'serve_after_bounce' &&
      events.receiverBounceTime !== null &&
      t - events.receiverBounceTime >= 0.095 - 1e-9 &&
      (pos.z >= serve.contactZ - 1e-6 || vel.y <= 0.250001)
    ) {
      // Counterfactual view: identical flight, remove only vertical-axis
      // spin at the instant of reception. Recalculate both impulse and flight.
      if (options?.omitSidespinAtReturn) spin = { ...spin, y: 0 };
      const velBefore = { ...vel };
      const spinBefore = { ...spin };
      const hit = hitReceiverRacket(vel, spin, config);
      vel = hit.velAfter;
      spin = hit.spinAfter;
      events.contactTime = t;
      phase = 'return_flight';
      contact = {
        pos: { ...pos },
        velBefore,
        spinBefore,
        velAfter: { ...vel },
        spinAfter: { ...spin },
        racketNormal: hit.normal,
        spinDeflection: hit.spinDeflection,
      };
      samples.push({ t, pos: { ...pos }, vel: { ...vel }, spin: { ...spin }, spinAngle, phase });
      continue;
    }

    // Check out-of-bounds during return flight
    if (phase === 'return_flight') {
      // Ball dropped below table level outside table bounds
      if (pos.y <= BALL_RADIUS && !isOnTable(pos.x, pos.z)) {
        landingPos = { ...pos };
        if (pos.z > 0) {
          outcome = 'short';
        } else if (pos.x < -TABLE_HALF_WIDTH) {
          outcome = 'wide_left';
        } else if (pos.x > TABLE_HALF_WIDTH) {
          outcome = 'wide_right';
        } else {
          outcome = 'long';
        }
        samples.push({ t, pos: { ...pos }, vel: { ...vel }, spin: { ...spin }, spinAngle, phase: 'ended' });
        break;
      }
      // Or flew way past opponent end line / wide
      if (pos.z < -TABLE_HALF_LENGTH - 0.85 || Math.abs(pos.x) > TABLE_HALF_WIDTH + 0.85 || pos.y < -0.3) {
        landingPos = { ...pos };
        if (pos.x < -TABLE_HALF_WIDTH) outcome = 'wide_left';
        else if (pos.x > TABLE_HALF_WIDTH) outcome = 'wide_right';
        else outcome = 'long';
        samples.push({ t, pos: { ...pos }, vel: { ...vel }, spin: { ...spin }, spinAngle, phase: 'ended' });
        break;
      }
    }

    // After valid landing on opponent's side, continue a short graceful arc
    if (phase === 'return_after_bounce') {
      postBounceTime += dt;
      if (postBounceTime > 0.34 || pos.z < -TABLE_HALF_LENGTH - 0.75 || pos.y < -0.3) {
        samples.push({ t, pos: { ...pos }, vel: { ...vel }, spin: { ...spin }, spinAngle, phase: 'ended' });
        break;
      }
    }

    if (next.plane || pos.z === 0 || step % recordEvery === 0) {
      samples.push({ t, pos: { ...pos }, vel: { ...vel }, spin: { ...spin }, spinAngle, phase });
    }
  }

  const totalTime = samples[samples.length - 1]?.t ?? 0;
  const explanation = !contact && events.netHitTime === null
    ? (options?.lang === 'en' ? 'Invalid serve. Change the brush speed.' : 'Ошибка подачи. Измените силу вращения.')
    : events.netHitTime !== null && !contact
    ? (options?.lang === 'en' ? 'Serve hit the net before the return.' : 'Подача попала в сетку до приёма.')
    : buildExplanation(
    outcome,
    serve,
    config,
    landingPos,
    contact?.spinDeflection ?? null,
    contact?.velAfter.y ?? null,
    options?.lang ?? 'ru'
  );

  return {
    samples,
    totalTime,
    events,
    contact,
    outcome,
    landingPos,
    explanation,
  };
}

/**
 * Simulate "Сделай спин" (Make the Spin) mode:
 * Player stands on the near side (z > 0), tosses the ball, and strikes it with their racket
 * using exact hollow-sphere oblique impact physics (no opponent).
 */
export function simulateMakeSpin(
  startPos: Vec3,
  config: MakeSpinConfig,
  options?: { dt?: number; recordEvery?: number; lang?: 'ru' | 'en' }
): SimulationResult {
  const dt = options?.dt ?? 0.002;
  const recordEvery = options?.recordEvery ?? 2;
  const tossDur = MAKE_SPIN_TOSS_DURATION;
  const rubber = RUBBERS[config.rubber];

  const samples: SimSample[] = [];
  const events: SimulationResult['events'] = {
    serveHitTime: tossDur,
    serverBounceTime: null,
    receiverBounceTime: null,
    contactTime: tossDur,
    returnBounceTime: null,
    netHitTime: null,
  };

  let spinAngle = 0;

  // 1. Vertical toss phase (0 .. tossDur)
  const tossHeight = GRAVITY * tossDur ** 2 / 8;
  const tossEnd = tossDur;
  const tossSteps = 44;
  for (let i = 0; i < tossSteps; i++) {
    const u = i / tossSteps;
    const ts = u * tossEnd;
    const y = startPos.y + 4 * tossHeight * u * (1 - u);
    const vy = (4 * tossHeight * (1 - 2 * u)) / tossEnd;
    samples.push({
      t: ts,
      pos: { x: startPos.x, y, z: startPos.z },
      vel: { x: 0, y: vy, z: 0 },
      spin: { x: 0, y: 0, z: 0 },
      spinAngle: 0,
      phase: 'serve_toss',
    });
  }

  // 2. Exact hollow-sphere impact with player's racket
  const n = getRacketNormal(config.pitchDeg, config.yawDeg);
  const el = config.swingElevationDeg * DEG2RAD;
  const az = config.swingAzimuthDeg * DEG2RAD;
  const vSwing: Vec3 = {
    x: Math.cos(el) * Math.sin(az) * config.swingSpeed,
    y: Math.sin(el) * config.swingSpeed,
    z: -Math.cos(el) * Math.cos(az) * config.swingSpeed,
  };
  const velBefore: Vec3 = { x: 0, y: -.5 * GRAVITY * tossDur, z: 0 };
  const spinBefore: Vec3 = { x: 0, y: 0, z: 0 };

  const impact = racketImpact(velBefore, spinBefore, n, vSwing, rubber);

  // 2b. Smooth rubber-on-ball dwell window (22 frames of visible brushing & spin-up!)
  const dwellSteps = 22;
  const dwellDt = CONTACT_DWELL_DURATION / dwellSteps;
  let pos: Vec3 = { ...startPos };
  for (let i = 0; i <= dwellSteps; i++) {
    const u = i / dwellSteps;
    const e = smoothstep01(u);
    const dVel = lerpVec(velBefore, impact.velAfter, e);
    const dSpin = lerpVec(spinBefore, impact.spinAfter, e);
    samples.push({
      t: tossEnd + i * dwellDt,
      pos: { ...pos },
      vel: dVel,
      spin: dSpin,
      spinAngle,
      phase: 'serve_dwell',
    });
    if (i === dwellSteps) break;
    pos = add(pos, scale(dVel, dwellDt));
    spinAngle += len(dSpin) * dwellDt;
  }

  let vel: Vec3 = { ...impact.velAfter };
  let spin: Vec3 = { ...impact.spinAfter };
  let phase: TrajectoryPhase = 'return_flight';

  const noSpinPoints = simulateNoSpinReference(pos, vel);

  const contact: SimulationResult['contact'] = {
    pos: { ...startPos },
    velBefore,
    spinBefore,
    velAfter: { ...vel },
    spinAfter: { ...spin },
    racketNormal: n,
    spinDeflection: { x: 0, y: 0, z: 0 },
  };

  let outcome: ReturnOutcome = 'short';
  let landingPos: Vec3 | null = null;
  let t = tossDur + CONTACT_DWELL_DURATION;
  let step = 0;
  let postBounceTime = 0;
  const maxTime = tossDur + 2.2;

  samples.push({ t, pos: { ...pos }, vel: { ...vel }, spin: { ...spin }, spinAngle, phase });

  while (t < maxTime) {
    const before = pos;
    const next = flightStep(pos, vel, spin, dt);
    pos = next.pos;
    vel = next.vel;
    spin = next.spin;
    spinAngle += len(spin) * next.elapsed;
    t += next.elapsed;
    step++;

    if (next.net && phase !== 'return_after_bounce') {
      events.netHitTime = t;
      outcome = 'net';
      pos.z = Math.sign(before.z) * BALL_RADIUS;
      samples.push({ t, pos, vel, spin, spinAngle, phase: 'ended' });
      break;
    }

    if (next.plane && isOnTable(pos.x, pos.z)) {
      const bounced = bounceOnTable(vel, spin);
      vel = bounced.vel;
      spin = bounced.spin;

      if (phase === 'return_flight' && (pos.z > 0) !== (events.serverBounceTime === null)) {
        outcome = 'short';
        landingPos = { ...pos };
        samples.push({ t, pos, vel, spin, spinAngle, phase: 'ended' });
        break;
      }
      if (pos.z > 0 && events.serverBounceTime === null) {
        // First bounce on our own side (valid serve bounce 1!)
        events.serverBounceTime = t;
      } else if (pos.z < 0 && phase === 'return_flight') {
        // Landed on opponent's far side!
        events.returnBounceTime = t;
        landingPos = { ...pos };
        outcome = 'in';
        phase = 'return_after_bounce';
      }
    }

    // Out-of-bounds
    if (phase === 'return_flight') {
      if (pos.y <= BALL_RADIUS && !isOnTable(pos.x, pos.z)) {
        landingPos = { ...pos };
        if (pos.z > 0) outcome = 'short';
        else if (pos.x < -TABLE_HALF_WIDTH) outcome = 'wide_left';
        else if (pos.x > TABLE_HALF_WIDTH) outcome = 'wide_right';
        else outcome = 'long';
        samples.push({ t, pos: { ...pos }, vel: { ...vel }, spin: { ...spin }, spinAngle, phase: 'ended' });
        break;
      }
      if (pos.z < -TABLE_HALF_LENGTH - 0.85 || Math.abs(pos.x) > TABLE_HALF_WIDTH + 0.85 || pos.y < -0.3) {
        landingPos = { ...pos };
        if (pos.x < -TABLE_HALF_WIDTH) outcome = 'wide_left';
        else if (pos.x > TABLE_HALF_WIDTH) outcome = 'wide_right';
        else outcome = 'long';
        samples.push({ t, pos: { ...pos }, vel: { ...vel }, spin: { ...spin }, spinAngle, phase: 'ended' });
        break;
      }
    }

    if (phase === 'return_after_bounce') {
      postBounceTime += dt;
      if (postBounceTime > 0.36 || pos.z < -TABLE_HALF_LENGTH - 0.75 || pos.y < -0.3) {
        samples.push({ t, pos: { ...pos }, vel: { ...vel }, spin: { ...spin }, spinAngle, phase: 'ended' });
        break;
      }
    }

    if (next.plane || pos.z === 0 || step % recordEvery === 0) {
      samples.push({ t, pos: { ...pos }, vel: { ...vel }, spin: { ...spin }, spinAngle, phase });
    }
  }

  // Human-readable explanation of the spin created (RU / EN)
  const isEn = options?.lang === 'en';
  const totalRps = Math.round(len(contact.spinAfter) / (2 * Math.PI));
  const spinX = contact.spinAfter.x; // for -Z flight: +x is backspin, -x is topspin
  const spinY = contact.spinAfter.y;
  const spinParts: string[] = [];
  if (spinX > 35) spinParts.push(isEn ? 'backspin' : 'нижнее');
  else if (spinX < -35) spinParts.push(isEn ? 'topspin' : 'верхнее');
  if (Math.abs(spinY) > 35) {
    spinParts.push(
      isEn
        ? spinY > 0
          ? 'right sidespin'
          : 'left sidespin'
        : spinY > 0
          ? 'боковое правое'
          : 'боковое левое'
    );
  }
  if (Math.abs(contact.spinAfter.z) > 70) spinParts.push(isEn ? 'corkscrew' : 'винтовое');
  const spinText =
    spinParts.length > 0
      ? isEn
        ? `Generated spin: ${spinParts.join(' + ')} (${totalRps} rps).`
        : `Создано вращение: ${spinParts.join(' + ')} (${totalRps} об/с).`
      : isEn
        ? `Nearly flat ball (${totalRps} rps).`
        : `Почти плоский мяч (${totalRps} об/с).`;

  let explanation = '';
  if (isEn) {
    if (outcome === 'in') {
      explanation = `Serve in! ${spinText}`;
    } else if (outcome === 'net') {
      explanation = `Ball hit the net. ${spinText} Open the blade slightly or add swing speed.`;
    } else if (outcome === 'long') {
      explanation = `Serve went long! ${spinText} Close the blade or reduce swing speed.`;
    } else if (outcome === 'wide_left') {
      explanation = `Ball went wide left. ${spinText} Aim the racket or swing slightly right.`;
    } else if (outcome === 'wide_right') {
      explanation = `Ball went wide right. ${spinText} Aim the racket or swing slightly left.`;
    } else {
      explanation = `Ball fell short of the net. ${spinText} Increase swing speed or open the angle.`;
    }
  } else {
    if (outcome === 'in') {
      explanation = `Подача в стол! ${spinText}`;
    } else if (outcome === 'net') {
      explanation = `Мяч попал в сетку. ${spinText} Чуть откройте ракетку или добавьте силу маха.`;
    } else if (outcome === 'long') {
      explanation = `Перелёт за стол! ${spinText} Закройте ракетку или уменьшите силу маха.`;
    } else if (outcome === 'wide_left') {
      explanation = `Мяч ушёл влево мимо стола. ${spinText} Поверните ракетку или мах чуть правее.`;
    } else if (outcome === 'wide_right') {
      explanation = `Мяч ушёл вправо мимо стола. ${spinText} Поверните ракетку или мах чуть левее.`;
    } else {
      explanation = `Мяч не долетел до сетки. ${spinText} Увеличьте силу удара или откройте угол.`;
    }
  }

  if (outcome === 'short' && landingPos && landingPos.z < 0 && events.serverBounceTime === null) {
    explanation = isEn ? 'Serve missed the first bounce on your half.' : 'Мяч не отскочил на вашей половине перед сеткой.';
  }

  return {
    samples,
    totalTime: samples[samples.length - 1]?.t ?? 0,
    events,
    contact,
    outcome,
    landingPos,
    noSpinPoints,
    explanation,
  };
}

/**
 * Sample interpolated ball state at arbitrary time t along simulation result.
 */
export function sampleAtTime(sim: SimulationResult, t: number): SimSample {
  const { samples } = sim;
  if (samples.length === 0) {
    return {
      t: 0,
      pos: { x: 0, y: 0.2, z: 0 },
      vel: { x: 0, y: 0, z: 0 },
      spin: { x: 0, y: 0, z: 0 },
      spinAngle: 0,
      phase: 'ended',
    };
  }
  if (t <= samples[0].t) return samples[0];
  if (t >= samples[samples.length - 1].t) return samples[samples.length - 1];

  // Binary search
  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t <= t) lo = mid;
    else hi = mid;
  }

  const a = samples[lo];
  const b = samples[hi];
  const span = b.t - a.t;
  const alpha = span > 1e-9 ? (t - a.t) / span : 0;

  return {
    t,
    pos: {
      x: a.pos.x + (b.pos.x - a.pos.x) * alpha,
      y: a.pos.y + (b.pos.y - a.pos.y) * alpha,
      z: a.pos.z + (b.pos.z - a.pos.z) * alpha,
    },
    vel: {
      x: a.vel.x + (b.vel.x - a.vel.x) * alpha,
      y: a.vel.y + (b.vel.y - a.vel.y) * alpha,
      z: a.vel.z + (b.vel.z - a.vel.z) * alpha,
    },
    spin: {
      x: a.spin.x + (b.spin.x - a.spin.x) * alpha,
      y: a.spin.y + (b.spin.y - a.spin.y) * alpha,
      z: a.spin.z + (b.spin.z - a.spin.z) * alpha,
    },
    spinAngle: a.spinAngle + (b.spinAngle - a.spinAngle) * alpha,
    phase: a.phase,
  };
}

/**
 * Compute a 3D fan of return trajectories by sweeping racket pitch or yaw
 * around the current configuration (just like the educational 3D fan visual).
 */
export function computeTrajectoryFan(
  serve: ServePreset,
  config: ReceiverConfig,
  sweepAxis: 'pitch' | 'yaw' = 'pitch',
  steps = 15
): FanTrajectory[] {
  const results: FanTrajectory[] = [];
  const halfSpan = sweepAxis === 'pitch' ? 24 : 26;

  for (let i = 0; i < steps; i++) {
    const u = i / (steps - 1); // 0..1
    const delta = (u * 2 - 1) * halfSpan;
    const pitchDeg =
      sweepAxis === 'pitch'
        ? Math.max(-45, Math.min(55, config.pitchDeg + delta))
        : config.pitchDeg;
    const yawDeg =
      sweepAxis === 'yaw'
        ? Math.max(-45, Math.min(45, config.yawDeg + delta))
        : config.yawDeg;

    const sim = simulateServeAndReturn(
      serve,
      { ...config, pitchDeg, yawDeg },
      { dt: 0.004, recordEvery: 2, skipToss: true }
    );

    const returnPoints: Vec3[] = [];
    for (const s of sim.samples) {
      if (
        s.phase === 'return_flight' ||
        s.phase === 'return_after_bounce' ||
        (s.phase === 'ended' && sim.events.contactTime !== null && s.t >= sim.events.contactTime)
      ) {
        returnPoints.push(s.pos);
      }
    }

    if (returnPoints.length >= 2) {
      results.push({
        pitchDeg,
        yawDeg,
        outcome: sim.outcome,
        points: returnPoints,
      });
    }
  }

  return results;
}

/**
 * Find optimal (pitchDeg, yawDeg) that lands the return cleanly in the opponent's court.
 */
export function findOptimalAngles(
  serve: ServePreset,
  config: ReceiverConfig
): { pitchDeg: number; yawDeg: number } {
  let bestScore = Infinity;
  let bestPitch = config.pitchDeg;
  let bestYaw = config.yawDeg;

  const targetX = 0.0;
  const targetZ = -0.82;

  // Coarse grid search
  for (let pitch = -40; pitch <= 54; pitch += 3) {
    for (let yaw = -36; yaw <= 36; yaw += 3) {
      const sim = simulateServeAndReturn(
        serve,
        { ...config, pitchDeg: pitch, yawDeg: yaw },
        { dt: 0.005, recordEvery: 4, skipToss: true }
      );
      if (sim.outcome === 'in' && sim.landingPos && sim.contact) {
        const dx = sim.landingPos.x - targetX;
        const dz = sim.landingPos.z - targetZ;
        const lobPenalty = Math.max(0, sim.contact.velAfter.y - 2.2) * 0.6;
        const score = dx * dx * 2.2 + dz * dz + lobPenalty;
        if (score < bestScore) {
          bestScore = score;
          bestPitch = pitch;
          bestYaw = yaw;
        }
      }
    }
  }

  // Fine local refinement
  const cPitch = bestPitch;
  const cYaw = bestYaw;
  for (let pitch = cPitch - 4; pitch <= cPitch + 4; pitch += 1) {
    for (let yaw = cYaw - 4; yaw <= cYaw + 4; yaw += 1) {
      const sim = simulateServeAndReturn(
        serve,
        { ...config, pitchDeg: pitch, yawDeg: yaw },
        { dt: 0.003, recordEvery: 3, skipToss: true }
      );
      if (sim.outcome === 'in' && sim.landingPos && sim.contact) {
        const dx = sim.landingPos.x - targetX;
        const dz = sim.landingPos.z - targetZ;
        const lobPenalty = Math.max(0, sim.contact.velAfter.y - 2.2) * 0.6;
        const score = dx * dx * 2.2 + dz * dz + lobPenalty;
        if (score < bestScore) {
          bestScore = score;
          bestPitch = pitch;
          bestYaw = yaw;
        }
      }
    }
  }

  return { pitchDeg: Math.round(bestPitch), yawDeg: Math.round(bestYaw) };
}
