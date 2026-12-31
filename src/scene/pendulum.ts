import { MathUtils, Vector3, type Quaternion } from 'three';
import { SERVE_TOSS_DURATION } from '../physics/impact';

// Retargeted from the editor's pendulum_left world landmarks. Headings are
// unwrapped around -180° so the elbow travels behind the player. The abrupt
// change at 326–337 ms is spread over the backswing. The 664/745/792 ms
// poses become the load, low contact and inward follow-through respectively.
type Angles = [number, number, number, number, number, number, number];
type Key = { t: number; angles: Angles };
const rad = MathUtils.degToRad;
// World angular velocity at impact in rad/s, including the wrist release.
const impactRate: Angles = [6.28,-.69991,6.31,-1.06332,2.91696,-2.65862,-23.88082];
const keys: Key[] = [
  { t: -.680, angles: [-206.71,-39.05,-100.08,-.69,-22.75,0,1.86] },
  { t: -.585, angles: [-163.59,-39.81,-70.37,-2.19,31.06,0,-.11] },
  { t: -.47, angles: [-149,-42,-79,13,35,-1,0] },
  { t: -.354, angles: [-154,-47,-99.75,16.67,16.27,0,-.40] },
  { t: -.244, angles: [-238.86,-35.27,-130.48,-31.86,-22.03,-5.46,3.47] },
  { t: -.19, angles: [-243.82,-28.14,-123.34,-22.06,-53.89,-5.96,9.83] },
  { t: -.138, angles: [-201.65,-29.77,-112.97,-21.43,-86.05,-.09,8.64] },
  { t: -.077, angles: [-190,-7,-73,-17,-122,5,11] },
  { t: -.032, angles: [-180,-3,-42,-19,-137,9,16] },
  { t: 0, angles: [-169.8404,-2.0978,-19.8341,-21.3453,-138,8.4644,2.9702] },
  { t: .042, angles: [-171,-19,-13,-31,-131,3,-14] },
  { t: .112, angles: [-174.35,-22.74,13.07,-32.39,-101.94,-4.89,-9.88] },
  { t: .2, angles: [-154,-29,11,-19,-89,-5,-8] },
  { t: .36, angles: [-91,-51,20,1,-45,0,0] },
  { t: .55, angles: [-48,-58,22,10,0,0,0] },
];

// Snapshot of serve-edits/pendulum_left.json. The two axes include the
// independent racket rotation in the editor, which the arm angles lack.
const reference = [
  { ms: 0, face: [0.05184, 0.99492, -0.08628], shaft: [0.98418, -0.03625, 0.1734] },
  { ms: 95, face: [0.19428, 0.97636, 0.09469], shaft: [0.97494, -0.18152, -0.12865] },
  { ms: 326, face: [0.35243, 0.93008, -0.10365], shaft: [0.87544, -0.28851, 0.38778] },
  { ms: 436, sourceMs: 337, face: [-0.37929, 0.86765, -0.32144], shaft: [0.40465, 0.46796, 0.78566] },
  { ms: 490, sourceMs: 389, face: [-0.44365, 0.85517, 0.26807], shaft: [0.88748, 0.46085, -0.00141] },
  { ms: 542, sourceMs: 664, face: [-0.61765, 0.73206, 0.28742], shaft: [0.7093, 0.36066, 0.60566] },
  { ms: 640, sourceMs: 745, face: [-0.86593, 0.43038, 0.25485], shaft: [0.4727, 0.87072, 0.13569] },
  // The added impact key aligns the blade with the computed ball contact.
  { ms: 680, face: [-.56543,.1572,.80968], shaft: [.25046,.96804,-.01304] },
  { ms: 792, face: [-0.64271, 0.51791, 0.56453], shaft: [-0.70559, -0.11309, -0.69954] },
];
// Solve the tridiagonal system once per channel for a clamped cubic
// spline. Adjacent spans share velocity and acceleration at every knot.
function slopes(times: number[], poses: number[][], j: number) {
  const last = times.length - 1;
  const values = poses.map(p => p[j]);
  const v = values.map(() => 0);
  const c = values.map(() => 0);
  for (let i=1; i<last; ++i) {
    const a = times[i] - times[i-1];
    const b = times[i+1] - times[i];
    const left = (values[i] - values[i-1]) / a;
    const right = (values[i+1] - values[i]) / b;
    const pivot = 2*(a+b) - b*c[i-1];
    c[i] = a/pivot;
    v[i] = (3*(b*left + a*right) - b*v[i-1])/pivot;
  }
  for (let i=last-1; i>0; --i) v[i] -= c[i]*v[i+1];
  return v;
}

function spline(times: number[], poses: number[][], impact?: Angles) {
  const last = times.length - 1;
  const velocity = poses[0].map((_,j) => slopes(times, poses, j));
  const contact = times.indexOf(0);
  return (time: number) => {
    const i = times.findIndex(t => t > time);
    if (i < 0) return poses[last].slice();
    if (!i) return poses[0].slice();
    const span = times[i] - times[i-1];
    const u = (time - times[i-1]) / span;
    return poses[i-1].map((value, j) => {
      const v = velocity[j];
      const base = MathUtils.lerp(value, poses[i][j], u*u*(3-2*u));
      const tangent = span*u*(1-u)*((1-u)*v[i-1] - u*v[i]);
      if (!impact) return base + tangent;
      // This term is zero at impact with unit derivative, so the wrist
      // delivers the requested speed without moving the contact point.
      const width = j === 6 ? .025 : .05;
      const correction = time * Math.exp(-((time/width)**2));
      return base + tangent + (impact[j]-v[contact])*correction;
    });
  };
}

const arm = spline(keys.map(k => k.t), keys.map(k => k.angles.map(rad)), impactRate);
const blade = spline(reference.map(k => k.ms/1000), reference.map(k => [...k.face, ...k.shaft]));

// Keep the same preparation. Load the blade toward the abdomen, then
// release out to the server's right. Times are relative to ball contact.
const reverseKeys: Key[] = [
  { t: -.138, angles: [-201.65,-29.77,-112.97,-21.43,-86.05,-.09,8.64] },
  { t: -.077, angles: [-190,-7,-70,-24,-122,5,-8] },
  { t: -.032, angles: [-176,1,-37,-26,-140,12,-14] },
  { t: 0, angles: [-160.86802,-5.99133,-28.73093,-19.41078,-138.39539,7.03736,.16303] },
  { t: .034, angles: [-146,-14,-35,-19,-127,-6,16] },
  { t: .105, angles: [-132,-26,-49,-4,-88,-6,12] },
  { t: .2, angles: [-124,-39,-36,3,-65,-3,7] },
  { t: .36, angles: [-91,-51,20,1,-45,0,0] },
];
const reverseArm = spline(reverseKeys.map(k => k.t), reverseKeys.map(k => k.angles.map(rad)),
  [8.43973,-5.6632,-.07793,-6.8011,3.16229,-19.59219,26.7518]);

function reverseWeight(dt: number, loadedAt: number) {
  return MathUtils.smootherstep(dt,-.138,loadedAt) * (1-MathUtils.smootherstep(dt,.2,.36));
}

export type PendulumVariant = 'pure' | 'reverse' | 'side_back' | 'side_top';

export function pendulumAngles(t: number, variant: PendulumVariant | boolean = 'pure') {
  const mode: PendulumVariant =
    typeof variant === 'boolean' ? (variant ? 'reverse' : 'pure') : variant;
  const dt = t - SERVE_TOSS_DURATION;
  if (mode === 'reverse') {
    const weight = reverseWeight(dt, -.077);
    if (!weight) return arm(dt);
    const out = reverseArm(dt);
    if (weight === 1) return out;
    return arm(dt).map((a, i) => MathUtils.lerp(a, out[i], weight));
  }
  const base = arm(dt);
  if (mode === 'pure') return base;

  // Smooth, biomechanically natural under-cut (side_back) or upward-brush (side_top)
  // layered on top of the perfected pendulum_left spline so the arm never breaks.
  const bell = Math.exp(-((dt / .14) ** 2));
  const pulse = dt * Math.exp(-((dt / .048) ** 2));
  if (mode === 'side_back') {
    base[3] += rad(11.586) * bell + 0.999 * pulse;
    base[4] += rad(0.154) * bell;
    base[6] += -3.238 * pulse;
  } else if (mode === 'side_top') {
    base[3] += rad(-3.591) * bell + 6.100 * pulse;
    base[4] += rad(-8.150) * bell;
    base[6] += -12.000 * pulse;
  }
  return base;
}

// The reverse grip is fixed in hand space during the flick. Both the ball
// impulse and the displayed blade follow the very same wrist rotation.
const reverseFace = new Vector3(-.4275831,.56804935,-.7032017);
const reverseShaft = new Vector3(.29558354,-.64728174,-.70260709);

// Guide the tip inwards under the raised elbow, then flatten the blade
// outside the hand. Release these guides around contact for the wrist flick.
const reverseBlade = spline(
  [-.138,-.105,-.077,-.036,0,.065,.115,.2,.36],
  [
    [...reference[5].face, ...reference[5].shaft],
    [-.56,.69,.45,.60,.71,-.34],
    [-.16,.65,.74,-.16,.71,-.66],
    [.28,.38,.88,-.82,.57,.02],
    [.40,.16,.90,-.30,.95,-.03],
    [.05,.96,.28,.92,.07,-.38],
    [-.04,.99,.14,.95,.08,-.3],
    [-.32,.90,.30,.70,.46,-.55],
    [-.52,.80,.30,.46,.54,-.70],
  ],
);

export function pendulumRacket(
  t: number,
  face: Vector3,
  shaft: Vector3,
  reverseHand?: Quaternion,
  variant: PendulumVariant = reverseHand ? 'reverse' : 'pure'
) {
  const dt = t - SERVE_TOSS_DURATION;
  const outward = reverseHand ? reverseWeight(dt,-.105) : 0;
  if (outward < 1) {
    const weight = MathUtils.smootherstep(Math.abs(dt),0,dt < 0 ? .040 : .112)
      * (1-MathUtils.smootherstep(t,.792,1.12));
    if (weight) {
      const axes = blade(t);
      face.lerp(new Vector3().fromArray(axes),weight).normalize();
      shaft.lerp(new Vector3().fromArray(axes,3),weight).projectOnPlane(face).normalize();
    }
  }
  if (variant === 'side_back' || variant === 'side_top') {
    const tiltW = Math.exp(-((dt / .14) ** 2));
    const pitchDeg = variant === 'side_back' ? -15.657 : 15.628;
    const yawDeg = variant === 'side_back' ? -14.471 : 3.5;
    const tiltAxis = new Vector3().crossVectors(face, new Vector3(0, 1, 0));
    if (tiltAxis.lengthSq() > 1e-6) {
      tiltAxis.normalize();
      face.applyAxisAngle(tiltAxis, -rad(pitchDeg) * tiltW).normalize();
    }
    face.applyAxisAngle(new Vector3(0, 1, 0), rad(yawDeg) * tiltW).normalize();
    shaft.projectOnPlane(face).normalize();
    return;
  }
  if (!reverseHand || !outward) return;
  const guide = reverseBlade(dt);
  const flick = 1-MathUtils.smootherstep(Math.abs(dt),0,dt < 0 ? .033 : .038);
  const normal = new Vector3().fromArray(guide).lerp(reverseFace.clone().applyQuaternion(reverseHand),flick);
  const handle = new Vector3().fromArray(guide,3).lerp(reverseShaft.clone().applyQuaternion(reverseHand),flick);
  face.lerp(normal,outward).normalize();
  shaft.lerp(handle,outward).projectOnPlane(face).normalize();
}
