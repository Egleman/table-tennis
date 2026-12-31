import { MathUtils, Vector3, type Quaternion } from 'three';
import { SERVE_TOSS_DURATION } from '../physics/impact';

type Angles = [number, number, number, number, number, number, number];
type Key = { t: number; angles: Angles };
const rad = MathUtils.degToRad;

// Keep the low scoop from the editor, but sweep out to the player's
// right. The red face opens toward the chest before the wrist rolls up.
// World joint rates (rad/s) determine the rubber velocity at contact.
const impactRate: Angles = [17.12767, -11.12354, -8.93563, 5.84063, 2.19888, 1.25317, .89195];

const keys: Key[] = [
  { t: -.680, angles: [-122, -54, -22, -22, 12, 0, 0] },
  { t: -.340, angles: [-124, -58, -24, -24, 12, 0, 0] },
  { t: -.180, angles: [-143, -52, -4, -18, 19, -4, -4] },
  { t: -.090, angles: [-156, -42, 16, -24, 22, -7, -9] },
  { t: -.045, angles: [-150, -44, 21, -22, 24, -10, -13] },
  { t: 0, angles: [-119, -61, 6, -10, 28, -10, -14] },
  { t: .045, angles: [-87, -72, -10, -3, 32, 3, -12] },
  { t: .100, angles: [-72, -59, -28, 1, 34, 11, 2] },
  { t: .188, angles: [-65, -46, -32, 3, 43, 9, 3] },
  { t: .310, angles: [-58, -56, -14, 14, 24, 5, 0] },
  { t: .480, angles: [-48, -58, 22, 10, 0, 0, 0] },
];

// Hand-local axes. The inner rubber faces opposite the usual striking
// side. Keep the handle fixed in the fingers through the whole stroke.
const corkFace = new Vector3(.56678502, -.20878265, .79697211).normalize();
const corkShaft = new Vector3(.80366686, -.07277941, -.59061216).normalize();

function slopes(times: number[], poses: number[][], j: number) {
  const last = times.length - 1;
  const values = poses.map((p) => p[j]);
  const v = values.map(() => 0);
  const c = values.map(() => 0);
  for (let i = 1; i < last; ++i) {
    const a = times[i] - times[i - 1];
    const b = times[i + 1] - times[i];
    const left = (values[i] - values[i - 1]) / a;
    const right = (values[i + 1] - values[i]) / b;
    const pivot = 2 * (a + b) - b * c[i - 1];
    c[i] = a / pivot;
    v[i] = (3 * (b * left + a * right) - b * v[i - 1]) / pivot;
  }
  for (let i = last - 1; i > 0; --i) v[i] -= c[i] * v[i + 1];
  return v;
}

function spline(times: number[], poses: number[][], impact?: Angles) {
  const last = times.length - 1;
  const velocity = poses[0].map((_, j) => slopes(times, poses, j));
  const contact = times.indexOf(0);
  return (time: number) => {
    const i = times.findIndex((t) => t > time);
    if (i < 0) return poses[last].slice();
    if (!i) return poses[0].slice();
    const span = times[i] - times[i - 1];
    const u = (time - times[i - 1]) / span;
    return poses[i - 1].map((value, j) => {
      const v = velocity[j];
      const base = MathUtils.lerp(value, poses[i][j], u * u * (3 - 2 * u));
      const tangent = span * u * (1 - u) * ((1 - u) * v[i - 1] - u * v[i]);
      if (!impact) return base + tangent;
      const width = j === 6 ? 0.032 : 0.055;
      const correction = time * Math.exp(-((time / width) ** 2));
      return base + tangent + (impact[j] - v[contact]) * correction;
    });
  };
}

const corkArm = spline(
  keys.map((k) => k.t),
  keys.map((k) => k.angles.map(rad)),
  impactRate
);

export function corkscrewAngles(t: number): number[] {
  return corkArm(t - SERVE_TOSS_DURATION);
}

export function corkscrewRacket(face: Vector3, shaft: Vector3, handQ: Quaternion): void {
  face.copy(corkFace).applyQuaternion(handQ);
  shaft.copy(corkShaft).applyQuaternion(handQ);
}
