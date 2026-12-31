import type { SpinLevel } from '../physics/types';
import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { BALL_RADIUS, GRAVITY, RUBBERS, SERVE_TOSS_DURATION, racketImpact } from '../physics/impact';
import { pendulumAngles, pendulumRacket, type PendulumVariant } from './pendulum';
import { fanAngles, fanRacket } from './fanServe';
import { corkscrewAngles, corkscrewRacket } from './corkscrewServe';
import { grip } from './grip';
import { WINDUP, FOLLOW_THROUGH, motion, torso } from './serveMotion';

// Upper arm and forearm headings (+Z toward net, -X player's right) and
// elevations, forearm roll, wrist deviation and flexion. Degrees at keyframes,
// rad/s for the contact tangents relative to the turning chest.
type Angles = [number, number, number, number, number, number, number];
const contacts: Record<string, {hit: Angles; rate: Angles}> = {
  backspin: {
    hit: [-60.308, -78.885, -22.23, 7.773, 118.497, 1.345, 21.973],
    rate: [.436, 2.606, -3.588, -6.886, 4.236, -7.037, -13.136],
  },
  topspin: { hit: [-93.9488, -77.0, -24.1284, -2.6886, 61.1538, 1.4184, -12.9108], rate: [1.32497, 6.62306, -3.9062, 2.19862, 0.01285, -5.58314, 0.50788] },
  nospin: { hit: [-88.4571, -77.0, -22.0142, 1.4751, 89.3646, 7.8357, -6.5293], rate: [0.02415, 0.66837, -5.38046, -3.73904, 2.59056, 1.27919, -3.47267] },
  pendulum_left: {
    hit: [-159.257, 9.413, -28.2078, -24, -130, 5.7214, -2.0711],
    rate: [-1.80469, 1.34968, 2.27034, 1.29855, 3.77184, 6.96559, -24.13606],
  },
  reverse_pendulum: { hit: [-80.3126, 5.0, 34.8316, -21.0928, -106.1066, 6.3968, -2.9975], rate: [0.79715, -1.11189, -12.95112, -5.00966, -3.98076, 4.4094, 6.69435] },
  side_back: { hit: [-103.2163, -35.0841, 3.677, 8.321, -102.3262, -3.7006, 2.1811], rate: [10.22479, -6.1504, -1.34697, -8.4565, -0.38238, -7.42011, -3.05716] },
  side_top: { hit: [-98.6577, -24.7226, 5.6498, -2.4289, -37.4317, -1.824, 0.4887], rate: [8.41473, -5.14623, 3.25445, 1.0967, 0.95524, -9.08852, -5.46706] },
  tomahawk: {
    hit: [-98.464, -49.402, .098, 12.855, 121.417, 9.034, 2.356],
    rate: [6.275, 2.666, -11.7, -4.632, 3.419, -14.13, -9.223],
  },
  shovel: { hit: [-73.47, -49.37, 4.08, 6.0, 52.0, 7.12, 5.36], rate: [1.89, 1.708, -10.76, 3.86, -4.2, -9.0, -9.4] },
  corkscrew: { hit: [-56.0, -76.0, -23.25, 10.15, 115.0, 14.0, 14.0], rate: [2.119, -2.2, 6.526, -5.583, 3.268, 10.0, 6.142] },
};

const swings: Record<string, [Angles, Angles]> = {
  backspin: [[-122,-62,-52,36,68,6,14], [-28,-63,12,-15,98,8,-8]],
  topspin: [[-143,-61,-58,-19,54,13,-13], [-34,-45,15,20,48,-10,-10]],
  nospin: [[-137,-63,-52,14,75,6,2], [-33,-63,9,-7,91,9,-12]],
  pendulum_left: [[-155,-31,-45,30,-115,-6,-10], [-104,-9,24,-7,-96,12,-10]],
  reverse_pendulum: [[-83,-10,24,17,-90,-4,-12], [-52,-17,9,-21,-99,13,9]],
  side_back: [[-146,-33,-31,43,-110,-3,-5], [-45,-47,38,-2,-95,-14,-5]],
  side_top: [[-144,-34,-31,33,-105,1,-2], [-39,-44,50,18,-28,-14,-8]],
  tomahawk: [[-106,-40,-32,46,82,10,8], [-76,-48,22,-11,106,-4,-10]],
  shovel: [[-86,-54,34,-14,72,14,12], [-60,-40,-34,24,32,-10,-12]],
  corkscrew: [[-114,-56,-38,24,-116,6,6], [-54,-52,24,-12,-68,-12,-6]],
};

const rad = MathUtils.degToRad;
const axis = new Vector3(-1,0,0);
function direction(a: number, e: number) {
  return new Vector3(Math.sin(a)*Math.cos(e), Math.sin(e), Math.cos(a)*Math.cos(e));
}

function originalAngles(id: string, t: number) {
  const m = motion({id, legacy:true}, t);

  const { hit, rate } = contacts[id] ?? contacts.nospin;
  const [back, finish] = swings[id] ?? swings.nospin;
  const yaw = m.chestYaw - motion({id, legacy:true}, SERVE_TOSS_DURATION).chestYaw;
  const dt = m.dt;
  const u = Math.min(1, Math.abs(dt)/(dt < 0 ? WINDUP : FOLLOW_THROUGH));
  const eased = MathUtils.smoothstep(u,0,1);
  const pendulum = id === 'pendulum_left' || id === 'side_back' || id === 'side_top';
  const forehandPendulum = id === 'pendulum_left';
  const positive = hit[4] > 0;
  // Raise the elbow on the way out of the backswing. The forearm hangs
  // below it through the strike and the wrist releases across the ball.
  const toss = forehandPendulum
    ? [-166,-38,-61,1,-110,2,6]
    : positive ? [-119,-59,-26,13,57,0,0] : [-128,-47,-13,4,-104,0,0];
  const lift = MathUtils.smoothstep(t,0,.33);
  toss[0] += 12*lift;
  toss[1] -= 9*lift;
  toss[3] -= 7*lift;
  const ready = [-48,-58,22,10,0,0,0];
  return hit.map((value,i) => {
    const heading = i === 0 || i === 2;
    const endpoint = dt < 0 ? MathUtils.lerp(toss[i],back[i],m.load)
      : MathUtils.lerp(finish[i],ready[i],m.ready);
    if (forehandPendulum && i >= 5) {
      // The wrist loads during the last part of the downswing. A short
      // smooth release keeps the specified angular velocity at contact.
      const releaseTime = dt < 0 ? .014 : .011;
      const release = releaseTime * Math.tanh(dt/releaseTime);
      return rad(MathUtils.lerp(value,endpoint,eased)) + rate[i]*release*(1-eased);
    }
    // Let the torso lead, then release the wrist in the last part of the arc.
    const duration = i < 4 ? 1 : i === 4 ? .55 : .32;
    const tangent = dt * Math.max(0,1-u/duration)**2;
    const lateRoll = pendulum && dt < 0 && i === 4;
    const blend = lateRoll ? MathUtils.smoothstep(u,0,forehandPendulum ? .48 : .62) : eased;
    // Cock the wrist as the upper arm starts forward. The pulse and its
    // derivative vanish at impact, preserving the strike tangent.
    const cock = pendulum && i === 5 && dt < 0
      ? rad(13) * Math.sin(Math.PI * Math.min(1,u/.82))**2 : 0;
    return rad(MathUtils.lerp(value,endpoint,blend)) + cock + rate[i]*tangent
      + (heading ? yaw*(1-eased) : 0);
  });
}

// The original rig is retained for existing editor offsets. Applying those
// corrections a second time to the retargeted serve would distort the arm.
export function strike(id: string, t: number, original = false, level: SpinLevel | null = 'normal') {
  const m = motion({id, legacy:original}, t);
  const { shoulder } = torso(m);
  const isFan = id === 'shovel' && !original;
  const isCork = id === 'corkscrew' && !original;
  const variant: PendulumVariant =
    id === 'reverse_pendulum' ? 'reverse'
    : id === 'side_back' ? 'side_back'
    : id === 'side_top' ? 'side_top'
    : 'pure';
  const angles = isFan
    ? fanAngles(t)
    : isCork
      ? corkscrewAngles(t)
      : m.smoothPendulum
        ? pendulumAngles(t, variant)
        : originalAngles(id,t);
  const dt = t - SERVE_TOSS_DURATION;
  const eased = MathUtils.smoothstep(Math.abs(dt),0,dt < 0 ? WINDUP : FOLLOW_THROUGH);
  const [a,b,c,d,roll,deviation,flexion] = angles;
  const upper = direction(a,b), lower = direction(c,d);
  const hinge = upper.clone().cross(lower).normalize();
  const orient = (dir: Vector3) => {
    const x = dir.clone().negate();
    return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,hinge,x.clone().cross(hinge)));
  };
  const upperQ = orient(upper);
  const foreQ = orient(lower).multiply(new Quaternion().setFromAxisAngle(axis,roll));
  const handQ = foreQ.clone().multiply(new Quaternion().setFromEuler(new Euler(0,deviation,flexion)));
  const forearmEnd = shoulder.clone().addScaledVector(upper,.27841522);
  const wristPos = forearmEnd.clone().addScaledVector(lower,.28328838);
  const handPos = grip.palm.clone().applyQuaternion(handQ).add(wristPos);
  const racketNormal = grip.face.clone().applyQuaternion(handQ);
  const handleDir = grip.shaft.clone().applyQuaternion(handQ);
  if (isFan) fanRacket(t, racketNormal, handleDir);
  else if (isCork) corkscrewRacket(racketNormal, handleDir, handQ);
  else if (m.smoothPendulum) pendulumRacket(t, racketNormal, handleDir, variant === 'reverse' ? handQ : undefined, variant);
  const profile = !original && level && id !== 'nospin' && Math.abs(dt) < .065
    ? brushProfile(id, level) : null;
  if (profile) {
    const rates = brushRates(id, profile);
    // Zero offset and unit slope at contact. Ease to rest at both ends.
    const pulse = dt * (1 - (dt / .065) ** 2) ** 3;
    const [armTurn, foreTurn, handTurn] = rates.map(rate =>
      new Quaternion().setFromAxisAngle(rate.clone().normalize(), pulse * rate.length()));
    const arm = forearmEnd.clone().sub(shoulder).applyQuaternion(armTurn);
    const fore = wristPos.clone().sub(forearmEnd).applyQuaternion(foreTurn);
    handPos.sub(wristPos).applyQuaternion(handTurn);
    forearmEnd.copy(shoulder).add(arm);
    wristPos.copy(forearmEnd).add(fore);
    handPos.add(wristPos);
    upperQ.premultiply(armTurn);
    foreQ.premultiply(foreTurn);
    handQ.premultiply(handTurn);
    racketNormal.applyQuaternion(handTurn);
    handleDir.applyQuaternion(handTurn);
  }
  const racketCenter = handPos.clone().addScaledVector(handleDir,-.115);
  return {
    upperQ, foreQ, handQ, forearmEnd, wristPos,
    handPos, racketCenter, racketNormal, handleDir,
    swingProgress: .5 + Math.sign(dt)*.5*eased,
  };
}

const rubberOffset = .0055;
// Tangential speed multiplier and normal speed increment (m/s). The two
// components must be tuned together for high-slip and very short serves.
function brushProfile(id: string, level: SpinLevel): [number, number] | null {
  if (level === 'normal') {
    // Increase tangential speed only, preserving the edited contact pose.
    return id === 'pendulum_left' || id === 'reverse_pendulum' ? [1.1, 0] : null;
  }
  const strong = level === 'strong';
  if (id === 'corkscrew') return strong ? [1.06, 0] : [.98, .18];
  if (id === 'side_back') return strong ? [1.1, .2] : [.8, 0];
  if (id === 'backspin') return strong ? [1.2, -.08] : [.8, 0];
  if (id === 'shovel') return strong ? [1.15, -.56] : [.8, -.38];
  return strong ? [1.2, 0] : [.8, 0];
}

const brushCache = new Map<string, Vector3[]>();
function brushRates(id: string, [factor, push]: [number, number]) {
  const key = `${id}:${factor}:${push}`;
  const cached = brushCache.get(key);
  if (cached) return cached;
  // Measure the unmodified swing before applying any level adjustment.
  const pose = strike(id, SERVE_TOSS_DURATION, false, null);
  const { shoulder } = torso(motion({ id }, SERVE_TOSS_DURATION));
  const n = pose.racketNormal;
  const relative = surfaceVelocity(id, false, null);
  relative.y += GRAVITY * SERVE_TOSS_DURATION / 2;
  const delta = relative.projectOnPlane(n).multiplyScalar(factor - 1).addScaledVector(n, push);

  // Minimum weighted angular rates satisfying Σ ω_i × r_i = Δv.
  // Use world-space segment rotations, favouring the short wrist lever.
  const levers = [
    pose.forearmEnd.clone().sub(shoulder),
    pose.wristPos.clone().sub(pose.forearmEnd),
    pose.racketCenter.addScaledVector(n, rubberOffset).sub(pose.wristPos),
  ];
  const weights = [1, 2, 6];
  const columns = [new Vector3(1,0,0), new Vector3(0,1,0), new Vector3(0,0,1)] as const;
  const responses = columns.map(axis => levers.reduce((sum, r, i) =>
    sum.addScaledVector(r.clone().cross(axis).cross(r), weights[i]), new Vector3()));
  const dual = delta.applyMatrix4(new Matrix4().makeBasis(responses[0], responses[1], responses[2]).invert());
  const rates = levers.map((r,i) => r.cross(dual).multiplyScalar(weights[i]));
  brushCache.set(key, rates);
  return rates;
}

export function surfaceVelocity(id: string, original = false, level: SpinLevel | null = 'normal') {
  const step = .00001;
  function patch(dt: number) {
    const p = strike(id, SERVE_TOSS_DURATION+dt,original,level);
    return p.racketCenter.addScaledVector(p.racketNormal,rubberOffset);
  }
  return patch(step).sub(patch(-step)).multiplyScalar(.5/step);
}

export function launch(id: string, original = false, level: SpinLevel = 'normal') {
  const { racketCenter, racketNormal: n } = strike(id, SERVE_TOSS_DURATION,original);
  const rubber = RUBBERS.inverted;
  const incoming = new Vector3(0,-GRAVITY*SERVE_TOSS_DURATION/2,0);
  const impact = racketImpact(incoming,new Vector3(),n,surfaceVelocity(id,original,level),
    rubber);
  const {x,y,z} = racketCenter.addScaledVector(n, BALL_RADIUS+rubberOffset);
  return {
    startPos: {x,y,z}, startVel: impact.velAfter, startSpin: impact.spinAfter,
    serverRacketPitch: MathUtils.radToDeg(Math.asin(n.y)),
    serverRacketYaw: MathUtils.radToDeg(Math.atan2(n.x,n.z)),
  };
}
