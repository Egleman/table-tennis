import { BALL_RADIUS, TABLE_HALF_LENGTH, TABLE_HALF_WIDTH } from '../physics/serves';
import { getRacketNormal, SERVE_TOSS_DURATION } from '../physics/simulation';
import type { MakeSpinConfig, ServePreset, Vec3 } from '../physics/types';

export interface ServerArmPose {
  /** Exact center of the red racket blade */
  racketCenter: Vec3;
  /** Unit normal of the red racket face */
  racketNormal: Vec3;
  /** Unit vector along the racket handle (pointing from blade toward wrist/forearm) */
  handleDir: Vec3;
  /** Hand/palm center locked to the racket handle */
  handPos: Vec3;
  /** Wrist joint */
  wristPos: Vec3;
  /** Forearm end (sleeve/elbow side) */
  forearmEnd: Vec3;
  /** Exact contact point on the ball surface */
  contactPoint: Vec3;
  /** Unit tangent direction showing how the rubber brushes the ball at contact */
  brushDir: Vec3;
  /** Full smooth circular white swing arc curve (48 points) */
  fullSwingArc: Vec3[];
  /** Current normalized progress along the swing arc (0..1, 0.5 = exact ball contact) */
  swingProgress: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function normalize3(v: Vec3): Vec3 {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

/** Rodrigues' rotation of vector v around unit axis k by angle theta (radians) */
function rotateAroundAxis(v: Vec3, k: Vec3, theta: number): Vec3 {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const kv = dot3(k, v);
  const kxv = cross3(k, v);
  return {
    x: v.x * c + kxv.x * s + k.x * kv * (1 - c),
    y: v.y * c + kxv.y * s + k.y * kv * (1 - c),
    z: v.z * c + kxv.z * s + k.z * kv * (1 - c),
  };
}

/** Project a hint vector cleanly into the plane perpendicular to normal (guaranteed never to flip!) */
function projectInPlane(hint: Vec3, normal: Vec3, fallback: Vec3): Vec3 {
  const dn = dot3(hint, normal);
  const p: Vec3 = {
    x: hint.x - normal.x * dn,
    y: hint.y - normal.y * dn,
    z: hint.z - normal.z * dn,
  };
  if (Math.hypot(p.x, p.y, p.z) < 0.15) {
    const df = dot3(fallback, normal);
    return normalize3({
      x: fallback.x - normal.x * df,
      y: fallback.y - normal.y * df,
      z: fallback.z - normal.z * df,
    });
  }
  return normalize3(p);
}

/**
 * Evaluate a smooth circular arc:
 *   P(θ) = C + R * (sin(θ) * tangent + (1 - cos(θ)) * inwardDir)
 * At θ = 0, P(0) === C and P'(0) === R * tangent.
 */
function clampAboveTable(p: Vec3, minY: number): Vec3 {
  const overTable =
    Math.abs(p.x) <= TABLE_HALF_WIDTH + 0.08 &&
    Math.abs(p.z) <= TABLE_HALF_LENGTH + 0.08;
  if (overTable && p.y < minY) {
    return { x: p.x, y: minY, z: p.z };
  }
  return p;
}

function evalCircularArc(
  contactCenter: Vec3,
  tangent: Vec3,
  inwardDir: Vec3,
  radius: number,
  theta: number
): Vec3 {
  const s = Math.sin(theta);
  const oneMinusC = 1 - Math.cos(theta);
  const raw: Vec3 = {
    x: contactCenter.x + radius * (s * tangent.x + oneMinusC * inwardDir.x),
    y: contactCenter.y + radius * (s * tangent.y + oneMinusC * inwardDir.y),
    z: contactCenter.z + radius * (s * tangent.z + oneMinusC * inwardDir.z),
  };
  return clampAboveTable(raw, 0.14);
}

function computeInwardDir(tangent: Vec3, pivotHint: Vec3): Vec3 {
  const proj = dot3(pivotHint, tangent);
  const ortho: Vec3 = {
    x: pivotHint.x - tangent.x * proj,
    y: pivotHint.y - tangent.y * proj,
    z: pivotHint.z - tangent.z * proj,
  };
  if (Math.hypot(ortho.x, ortho.y, ortho.z) < 0.15) {
    return normalize3(cross3(tangent, { x: 0, y: 1, z: 0 }));
  }
  return normalize3(ortho);
}

function normalFromPitchYawFar(pitchDeg: number, yawDeg: number): Vec3 {
  const pr = (pitchDeg * Math.PI) / 180;
  const yr = (yawDeg * Math.PI) / 180;
  return normalize3({
    x: Math.cos(pr) * Math.sin(yr),
    y: Math.sin(pr),
    z: Math.cos(pr) * Math.cos(yr),
  });
}

function getOpponentServeStyle(serve: ServePreset): {
  brushDir: Vec3;
  pivotHint: Vec3;
  handleHint: Vec3;
  arcRad: number;
  maxTheta: number;
} {
  switch (serve.id) {
    case 'backspin':
      return {
        brushDir: normalize3({ x: 0.06, y: -0.56, z: 0.82 }),
        pivotHint: { x: -0.45, y: 0.65, z: -0.60 },
        handleHint: { x: -0.85, y: -0.15, z: -0.45 },
        arcRad: 0.36,
        maxTheta: 1.0,
      };
    case 'topspin':
      return {
        brushDir: normalize3({ x: 0.06, y: 0.60, z: 0.79 }),
        pivotHint: { x: -0.45, y: -0.58, z: -0.68 },
        handleHint: { x: -0.85, y: -0.20, z: -0.45 },
        arcRad: 0.36,
        maxTheta: 1.0,
      };
    case 'nospin':
      return {
        brushDir: normalize3({ x: 0.04, y: -0.05, z: 0.99 }),
        pivotHint: { x: -0.78, y: 0.12, z: -0.60 },
        handleHint: { x: -0.88, y: -0.15, z: -0.42 },
        arcRad: 0.44,
        maxTheta: 0.65,
      };
    case 'pendulum_left':
    case 'side_back':
    case 'side_top':
      return {
        brushDir: normalize3({
          x: -0.80,
          y: serve.id === 'side_back' ? -0.38 : serve.id === 'side_top' ? 0.38 : 0.04,
          z: 0.52,
        }),
        pivotHint: { x: -0.40, y: 0.45, z: -0.80 },
        // Authentic Pendulum grip: handle points UP-RIGHT so paddle hangs downward like a pendulum!
        handleHint: { x: -0.45, y: 0.82, z: -0.35 },
        arcRad: 0.34,
        maxTheta: 1.12,
      };
    case 'reverse_pendulum':
    case 'tomahawk':
    case 'shovel':
      return {
        brushDir: normalize3({
          x: 0.74,
          y: serve.id === 'tomahawk' ? -0.48 : serve.id === 'shovel' ? 0.42 : 0.04,
          z: 0.50,
        }),
        pivotHint: { x: -0.45, y: serve.id === 'shovel' ? -0.25 : 0.42, z: -0.78 },
        handleHint: { x: -0.65, y: serve.id === 'tomahawk' ? 0.65 : -0.25, z: -0.40 },
        arcRad: 0.35,
        maxTheta: 1.10,
      };
    case 'corkscrew':
    default:
      return {
        brushDir: normalize3({ x: -0.78, y: 0.22, z: 0.58 }),
        pivotHint: { x: -0.45, y: 0.35, z: -0.82 },
        handleHint: { x: -0.72, y: 0.45, z: -0.50 },
        arcRad: 0.34,
        maxTheta: 1.08,
      };
  }
}

/**
 * Build a rigid, singularity-free forearm + hand + racket pose along a circular arc.
 * Because the ENTIRE (normal, handleDir, forearmDir) frame is defined cleanly at contact (θ = 0)
 * and rigidly rotated by Rodrigues' formula around rotAxis, the arm NEVER flips or detaches!
 */
function buildRigidSwingPose(
  contactPoint: Vec3,
  contactNormal: Vec3,
  brushDir: Vec3,
  pivotHint: Vec3,
  handleHint: Vec3,
  forearmBackBias: Vec3,
  arcRad: number,
  maxTheta: number,
  t: number
): ServerArmPose {
  const hitT = SERVE_TOSS_DURATION;
  const inwardDir = computeInwardDir(brushDir, pivotHint);
  const rotAxis = normalize3(cross3(inwardDir, brushDir));

  // Exact flush touch: visual ball radius (BALL_RADIUS * 1.45) + half blade thickness (0.0055)
  const ballTouchOffset = BALL_RADIUS * 1.45 + 0.0055;
  const contactCenter: Vec3 = {
    x: contactPoint.x - contactNormal.x * ballTouchOffset,
    y: contactPoint.y - contactNormal.y * ballTouchOffset,
    z: contactPoint.z - contactNormal.z * ballTouchOffset,
  };

  // Base handle & forearm directions strictly at contact (θ = 0) — ZERO discontinuity during swing!
  const baseHandleDir = projectInPlane(handleHint, contactNormal, { x: 1, y: 0, z: 0 });
  const baseForearmDir = normalize3({
    x: baseHandleDir.x * 0.78 + forearmBackBias.x * 0.22,
    y: baseHandleDir.y * 0.78 + forearmBackBias.y * 0.22,
    z: baseHandleDir.z * 0.78 + forearmBackBias.z * 0.22,
  });

  // Real athletic serve stroke timing: ~0.16s from backswing to contact (racket speed ~4-5 m/s matching ball!)
  const followTheta = maxTheta * 0.55;
  const halfSwingDur = 0.16;
  const rawU = clamp01((t - (hitT - halfSwingDur)) / (2 * halfSwingDur));
  const u = rawU - Math.sin(rawU * Math.PI * 2) / (Math.PI * 4.5);
  const theta =
    u <= 0.5
      ? -(1 - u * 2) * maxTheta
      : (u * 2 - 1) * followTheta;

  const racketCenter = evalCircularArc(contactCenter, brushDir, inwardDir, arcRad, theta);

  // Rigidly rotate the entire racket + hand + forearm frame smoothly around rotAxis!
  const rotAngle = theta * 0.58;
  const racketNormal = normalize3(rotateAroundAxis(contactNormal, rotAxis, rotAngle));
  const handleDir = normalize3(rotateAroundAxis(baseHandleDir, rotAxis, rotAngle));
  const forearmDir = normalize3(rotateAroundAxis(baseForearmDir, rotAxis, rotAngle));

  const handPos = clampAboveTable(
    {
      x: racketCenter.x + handleDir.x * 0.115,
      y: racketCenter.y + handleDir.y * 0.115,
      z: racketCenter.z + handleDir.z * 0.115,
    },
    0.13
  );
  const wristPos = clampAboveTable(
    {
      x: racketCenter.x + handleDir.x * 0.185,
      y: racketCenter.y + handleDir.y * 0.185,
      z: racketCenter.z + handleDir.z * 0.185,
    },
    0.15
  );
  // Keep elbow/sleeve end naturally angled UP toward the player's shoulder (never flat on the table!)
  const rawForearmEnd: Vec3 = {
    x: wristPos.x + forearmDir.x * 0.28,
    y: Math.max(wristPos.y + 0.11, wristPos.y + forearmDir.y * 0.28),
    z: wristPos.z + forearmDir.z * 0.28,
  };
  const forearmEnd = clampAboveTable(rawForearmEnd, 0.26);

  const fullSwingArc: Vec3[] = [];
  const arcSteps = 48;
  for (let i = 0; i <= arcSteps; i++) {
    const frac = i / arcSteps;
    const a = frac <= 0.5 ? -(1 - frac * 2) * maxTheta : (frac * 2 - 1) * followTheta;
    fullSwingArc.push(evalCircularArc(contactCenter, brushDir, inwardDir, arcRad, a));
  }

  return {
    racketCenter,
    racketNormal,
    handleDir,
    handPos,
    wristPos,
    forearmEnd,
    contactPoint: { ...contactPoint },
    brushDir,
    fullSwingArc,
    swingProgress: u,
  };
}

/**
 * Smooth circular anatomical swing for the OPPONENT (far side, z < 0) in Receive/Training mode.
 */
export function computeServerArmPose(serve: ServePreset, t: number): ServerArmPose {
  const style = getOpponentServeStyle(serve);
  const contactNormal = normalFromPitchYawFar(serve.serverRacketPitch, serve.serverRacketYaw);
  return buildRigidSwingPose(
    serve.startPos,
    contactNormal,
    style.brushDir,
    style.pivotHint,
    style.handleHint,
    { x: -0.3, y: 0.15, z: -0.9 },
    style.arcRad,
    style.maxTheta,
    t
  );
}

/**
 * Smooth circular anatomical swing & authentic serve-specific grip posture for YOUR hand
 * on the near side (z ≈ +1.34) in "Сделай спин" (Make the Spin) mode!
 */
export function computeMakeSpinArmPose(
  startPos: Vec3,
  config: MakeSpinConfig,
  t: number,
  presetId?: string
): ServerArmPose {
  const DEG2RAD = Math.PI / 180;
  const contactNormal = getRacketNormal(config.pitchDeg, config.yawDeg);
  // Real right-handed player ('right', default) holds racket to the right of their body:
  // so from the racket handle, the forearm goes LEFT (-X), UP (+Y), and BACK (+Z) toward the shoulder!
  // Mirror (+X) for left-handed ('left').
  const s = (config.armSide ?? 'right') === 'right' ? -1 : 1;

  const el = config.swingElevationDeg * DEG2RAD;
  const az = config.swingAzimuthDeg * DEG2RAD;
  const brushDir = normalize3({
    x: Math.cos(el) * Math.sin(az),
    y: Math.sin(el),
    z: -Math.cos(el) * Math.cos(az),
  });

  // Authentic distinct grip & swing-plane posture for each serve technique!
  let pivotHint: Vec3;
  let handleHint: Vec3;
  let arcRad = 0.36;
  let maxTheta = 1.12;

  if (presetId === 'pendulum_left' || presetId === 'side_back' || presetId === 'side_top') {
    pivotHint = { x: s * 0.48, y: presetId === 'side_top' ? 0.05 : 0.48, z: 0.76 };
    handleHint = { x: s * 0.52, y: 0.78, z: 0.34 };
    arcRad = 0.34;
    maxTheta = 1.15;
  } else if (presetId === 'reverse_pendulum' || presetId === 'shovel') {
    pivotHint = { x: s * 0.55, y: presetId === 'shovel' ? -0.15 : 0.32, z: 0.76 };
    handleHint = { x: s * 0.72, y: 0.45, z: 0.52 };
    arcRad = 0.35;
    maxTheta = 1.12;
  } else if (presetId === 'tomahawk') {
    pivotHint = { x: s * 0.50, y: 0.60, z: 0.62 };
    handleHint = { x: s * 0.42, y: 0.82, z: 0.38 };
    arcRad = 0.38;
    maxTheta = 1.10;
  } else if (presetId === 'backspin' || config.swingElevationDeg < -25) {
    // Classic forehand backspin push/serve: arm reaches from body (LEFT-UP-BACK) down-right to open blade!
    pivotHint = { x: s * 0.54, y: 0.62, z: 0.56 };
    handleHint = { x: s * 0.84, y: 0.24, z: 0.48 };
    arcRad = 0.36;
    maxTheta = 1.02;
  } else if (presetId === 'topspin' || config.swingElevationDeg > 12) {
    pivotHint = { x: s * 0.52, y: -0.45, z: 0.68 };
    handleHint = { x: s * 0.84, y: 0.14, z: 0.52 };
    arcRad = 0.36;
    maxTheta = 1.06;
  } else if (presetId === 'nospin') {
    pivotHint = { x: s * 0.78, y: 0.22, z: 0.58 };
    handleHint = { x: s * 0.84, y: 0.22, z: 0.50 };
    arcRad = 0.46;
    maxTheta = 0.66;
  } else {
    pivotHint = { x: s * 0.55, y: 0.35, z: 0.75 };
    handleHint = { x: s * 0.76, y: 0.38, z: 0.52 };
    arcRad = 0.35;
    maxTheta = 1.12;
  }

  return buildRigidSwingPose(
    startPos,
    contactNormal,
    brushDir,
    pivotHint,
    handleHint,
    { x: s * 0.60, y: 0.46, z: 0.65 },
    arcRad,
    maxTheta,
    t
  );
}
