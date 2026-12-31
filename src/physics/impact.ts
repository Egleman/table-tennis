import type { RubberSpec, RubberType, Vec3 } from './types';

export const TABLE_LENGTH = 2.74;
export const TABLE_HALF_LENGTH = TABLE_LENGTH / 2; // 1.37 m
export const TABLE_WIDTH = 1.525;
export const TABLE_HALF_WIDTH = TABLE_WIDTH / 2; // 0.7625 m
export const NET_HEIGHT = 0.1525;
export const NET_OVERHANG = 0.1525;
export const BALL_RADIUS = 0.02; // 40 mm diameter

// Representative covering profiles, not measured constants of a particular
// product. Inverted: TPar ~0.4 (Tiefenbacher & Durey, figs. 7–10).
export const RUBBERS: Record<RubberType, RubberSpec> = {
  inverted: {
    id: 'inverted',
    name: 'Гладкая накладка',
    shortName: 'Гладкая',
    description: 'Высокое трение (μ=1.15) и упругая губка (e_t=0.42). Сильно цепляет чужое вращение и мощно перекручивает.',
    restitution: 0.88,
    friction: 1.15,
    tangentialRestitution: 0.42,
  },
  short_pips: {
    id: 'short_pips',
    name: 'Короткие шипы',
    shortName: 'Кор. шипы',
    description: 'Умеренное трение (μ=0.50, e_n=0.85). Меньше реагируют на чужое вращение, удобны для плоской игры и жёсткого блока.',
    restitution: 0.85,
    friction: 0.50,
    tangentialRestitution: 0.30,
  },
  long_pips: {
    id: 'long_pips',
    name: 'Длинные шипы',
    shortName: 'Дл. шипы',
    description: 'Шипы сгибаются при контакте (μ_eff=0.12, e_n=0.70): мяч проскальзывает и сохраняет вектор вращения в пространстве — мощный реверс спина.',
    restitution: 0.70,
    friction: 0.12,
    tangentialRestitution: 0.0,
  },
  antispin: {
    id: 'antispin',
    name: 'Антиспин',
    shortName: 'Антиспин',
    description: 'Скользкий топшит (μ_eff=0.18) и мягкая гасящая губка (e_n=0.55): гасит скорость и вращение, возвращая короткий «пустой» мяч или мягкий реверс.',
    restitution: 0.55,
    friction: 0.18,
    tangentialRestitution: 0.0,
  },
};

export const RUBBER_LIST: RubberSpec[] = [
  RUBBERS.inverted,
  RUBBERS.short_pips,
  RUBBERS.long_pips,
  RUBBERS.antispin,
];

export const SERVE_TOSS_DURATION = .68;
// --- Peer-Reviewed ITTF 40+ Poly Ball Physical Constants ---
export const GRAVITY = 9.81;                       // m/s^2
// Hollow thin spherical shell inertia factor: I = (2/3) m R^2 => alpha = 2/3, 1/(1 + 1/alpha) = 2/5
const HOLLOW_SPHERE_ALPHA = 2 / 3;
const GRIP_IMPULSE_RATIO = HOLLOW_SPHERE_ALPHA / (1 + HOLLOW_SPHERE_ALPHA); // 2/5 = 0.40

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
 * Exact rigid-body oblique impact model for a hollow thin spherical shell (I = 2/3 m R^2)
 * with Coulomb sliding friction (μ), normal COR (e_n), and tangential shear elasticity (e_t)
 * (Rod Cross / ITTF oblique impact framework).
 *
 * Used identically for BOTH table bounce and racket contact!
 */
export function resolveHollowSphereImpact(
  vel: Vec3,
  spin: Vec3,
  normal: Vec3,
  surfaceVel: Vec3,
  en: number,
  mu: number,
  et: number
): { velAfter: Vec3; spinAfter: Vec3; spinImpulse: Vec3 } {
  const vRel = sub(vel, surfaceVel);
  const vn = dot(vRel, normal);
  if (vn >= 0) {
    return { velAfter: { ...vel }, spinAfter: { ...spin }, spinImpulse: { x: 0, y: 0, z: 0 } };
  }

  // Normal impulse per unit mass: j_n = -(1 + e_n) * v_n > 0
  const jn = -(1 + en) * vn;

  // Contact point relative to ball center: r_c = -R * n
  const rContact = scale(normal, -BALL_RADIUS);

  // Tangential slip velocity at contact patch: v_slip = v_t + (ω × r_c)
  const vTangential = sub(vRel, scale(normal, vn));
  const vSpinSurface = cross(spin, rContact);
  const vSlip = add(vTangential, vSpinSurface);
  const slipMag = len(vSlip);

  // Slip-to-grip boundary: j_t_grip = (2/5)*(1 + e_t)*|v_slip|, bounded by Coulomb μ * j_n
  let jtVec: Vec3 = { x: 0, y: 0, z: 0 };
  if (slipMag > 1e-6) {
    const jtGrip = GRIP_IMPULSE_RATIO * (1 + et) * slipMag;
    const jtMax = mu * jn;
    const jtMag = Math.min(jtGrip, jtMax);
    jtVec = scale(vSlip, -jtMag / slipMag);
  }

  // Exact conservation of linear & angular momentum:
  // v_after = v + j_n * n + j_t
  // ω_after = ω + (r_c × j_t) / ((2/3) R^2)
  const velAfter = add(vel, add(scale(normal, jn), jtVec));
  const invInertiaPerMass = 1 / (HOLLOW_SPHERE_ALPHA * BALL_RADIUS * BALL_RADIUS);
  const spinAfter = add(spin, scale(cross(rContact, jtVec), invInertiaPerMass));

  // Difference from the same impact with a stationary ball surface.
  // Limit both impulses separately: clipping is nonlinear on slippery rubber.
  const noSpinSlip = len(vTangential);
  const noSpinImpulse = noSpinSlip > 1e-9
    ? scale(vTangential, -Math.min(GRIP_IMPULSE_RATIO * (1 + et), mu * jn / noSpinSlip))
    : { x: 0, y: 0, z: 0 };
  return { velAfter, spinAfter, spinImpulse: sub(jtVec, noSpinImpulse) };
}

export function racketImpact(vel: Vec3, spin: Vec3, n: Vec3, surface: Vec3, rubber: RubberSpec) {
  // Approximate normal-speed dependence for smooth rubber (fig. 6).
  // Hold the low-speed plateau for serves, cap at the measured speed range.
  const approach = -dot(sub(vel, surface), n);
  const loss = rubber.id === 'inverted' ? .018 * Math.min(21, Math.max(0, approach - 3)) : 0;
  return resolveHollowSphereImpact(vel, spin, n, surface, rubber.restitution - loss,
    rubber.friction, rubber.tangentialRestitution);
}
