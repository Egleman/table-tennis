import { MathUtils, Vector3 } from 'three';
import { SERVE_TOSS_DURATION } from '../physics/impact';

// Retargeted from serve-edits/shovel.json ("Веер" / Fan serve):
// The racket sweeps smoothly along a rainbow arc UP, ACROSS (+X), and DOWN (-Y),
// contacting the ball right on the diagonal sideways-and-down fan sweep to impart
// BOTH strong sidespin and backspin simultaneously.
type Angles = [number, number, number, number, number, number, number];
type Key = { t: number; angles: Angles };
const rad = MathUtils.degToRad;

// Diagonal sideways (+X) + downward (-Y) fan brush right through contact
const impactRate: Angles = [3.0, -0.5, 7.4, -8.6, 2.2, -5.8, -4.2];

const keys: Key[] = [
  { t: -0.680, angles: [-54, -68, -4, 14, 48, 0, 2] },
  { t: -0.520, angles: [-64, -67, -10, -24, 38, 0, 0] },
  { t: -0.255, angles: [-88, -64, -26, -22, 52, 4, 2] },
  { t: -0.150, angles: [-80, -56, -48, -10, 72, 8, 6] },
  { t: -0.065, angles: [-70, -60, -32, 8, 56, 8, 6] },
  // Contact right on the top-downward rainbow sweep: hand rolled upright so fingers wrap the fan handle cleanly
  { t: 0.000,  angles: [-52, -62, -6, 14, 38, 12, 4] },
  // Continuing across and down the far side of the rainbow
  { t: 0.065,  angles: [-34, -64, 22, 0, 58, -4, -6] },
  { t: 0.145,  angles: [-38, -66, 28, -18, 84, -8, -10] },
  { t: 0.270,  angles: [-46, -62, 22, -4, 44, -2, -4] },
  { t: 0.480,  angles: [-48, -58, 22, 10, 0, 0, 0] },
];

const bladeKeys: { t: number; face: [number, number, number]; shaft: [number, number, number] }[] = [
  { t: -0.680, face: [0.42, 0.78, 0.45],   shaft: [0.84, -0.50, -0.12] },
  { t: -0.520, face: [-0.45, 0.36, 0.82],  shaft: [0.64, 0.72, 0.24] },
  { t: -0.255, face: [-0.18, 0.42, 0.89],  shaft: [0.81, 0.57, -0.10] },
  { t: -0.150, face: [-0.14, 0.27, 0.95],  shaft: [0.96, -0.20, 0.20] },
  { t: -0.065, face: [0.02, 0.32, 0.95],   shaft: [0.62, -0.77, 0.14] },
  // Contact: blade tilted open + slightly left so diagonal fan brush curves cleanly onto the table
  { t: 0.000,  face: [-0.24, 0.38, 0.89],  shaft: [-0.08, -0.92, 0.38] },
  { t: 0.065,  face: [-0.26, -0.08, 0.96], shaft: [-0.62, -0.76, -0.18] },
  { t: 0.145,  face: [-0.18, -0.56, 0.81], shaft: [-0.46, -0.62, -0.64] },
  { t: 0.270,  face: [-0.10, -0.15, 0.98], shaft: [-0.20, -0.82, -0.53] },
];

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
      const width = j === 6 ? 0.028 : 0.055;
      const correction = time * Math.exp(-((time / width) ** 2));
      return base + tangent + (impact[j] - v[contact]) * correction;
    });
  };
}

const fanArm = spline(
  keys.map((k) => k.t),
  keys.map((k) => k.angles.map(rad)),
  impactRate
);

const fanBlade = spline(
  bladeKeys.map((k) => k.t),
  bladeKeys.map((k) => [...k.face, ...k.shaft])
);

export function fanAngles(t: number): number[] {
  return fanArm(t - SERVE_TOSS_DURATION);
}

export function fanRacket(t: number, face: Vector3, shaft: Vector3): void {
  const dt = t - SERVE_TOSS_DURATION;
  const weight = 1 - MathUtils.smootherstep(dt, 0.22, 0.44);
  if (weight <= 0) return;
  const axes = fanBlade(dt);
  face.lerp(new Vector3().fromArray(axes), weight).normalize();
  shaft.lerp(new Vector3().fromArray(axes, 3), weight).projectOnPlane(face).normalize();
}
