import { MathUtils, Vector3, Quaternion, Euler } from 'three';
import { TABLE_HALF_LENGTH, SERVE_TOSS_DURATION } from '../physics/impact';

export const WINDUP = .17;
export const FOLLOW_THROUGH = .185;

interface Technique {
  // Chest yaw at windup, impact and follow-through in degrees.
  turn: number[];
  // Pelvis X, distance behind end line, crouch and forward lean.
  stance: number[];
}
const pendulum = { turn: [-88,-65,-24], stance: [.68,.43,.155,.61] };
const forehandPendulum = { ...pendulum, stance: [.72,.26,.155,.61] };
const sideBackPendulum = { ...pendulum, stance: [.52,.28,.17,.61] };
const sideTopPendulum = { ...pendulum, stance: [.62,.28,.155,.58] };
const drive = { turn: [-63,-33,-5], stance: [.12,.52,.15,.46] };
const techniques: Record<string, Technique> = {
  pendulum_left: forehandPendulum,
  side_back: sideBackPendulum,
  side_top: sideTopPendulum,
  reverse_pendulum: forehandPendulum,
  backspin: { ...drive, turn: [-71,-45,-16] },
  topspin: drive, nospin: drive,
  tomahawk: { turn: [-42,-24,-8], stance: [.18,.46,.255,.44] },
  shovel: { turn: [-28,-8,4], stance: [.14,.59,.195,.46] },
  corkscrew: { turn: [-58,-34,-12], stance: [.56,.46,.185,.50] },
};

export function motion(serve: { id: string; legacy?: boolean }, t: number) {
  const profile = techniques[serve.id] ?? pendulum;
  const [offset, depth, drop, lean] = profile.stance;
  const [wind, impact, finish] = profile.turn.map(MathUtils.degToRad);
  const dt = t - SERVE_TOSS_DURATION;
  const isPendulumSpline =
    profile === forehandPendulum || profile === sideBackPendulum || profile === sideTopPendulum;
  const smoothPendulum = isPendulumSpline && !serve.legacy;
  const phase = (a: number, b: number) => {
    const value = MathUtils.smoothstep(dt, a, b);
    if (!smoothPendulum || dt <= a || dt >= b) return value;
    // Ease the acceleration into and out of each phase over at most 30 ms.
    // The correction and its first two derivatives vanish at the inner join.
    const edge = Math.min(dt - a, b - dt);
    const width = Math.min(.03, (b-a)*.25);
    if (edge >= width) return value;
    const correction = 3 * (edge/(b-a))**2 * (1-edge/width)**3;
    return edge === dt-a ? value-correction : value+correction;
  };

  const load = phase(-.35, -WINDUP);
  const drive = phase(-.12, .105);
  const follow = phase(.005, .205);
  const ready = phase(.145, .55);
  const isAxe = serve.id === 'tomahawk';
  // Load over the rear (right) foot, then initiate the turn at the hips.
  // The chest follows and the left shoulder clears the path of the racket.
  const rise = phase(-SERVE_TOSS_DURATION, -.36);
  const sink = phase(-.29, .035);
  const transfer = phase(-.12, .175);
  const release = phase(-.105, .17);
  const unwind = phase(.1, .4);
  const chest = wind - (isAxe ? .62 * (1-load) : 0) + .07 * (1 - rise)
    + (finish - wind) * release + (impact - wind - .32 * (finish - wind)) * Math.sin(Math.PI * release);
  const chestYaw = MathUtils.lerp(chest, -.08, ready);
  const hipYaw = (.76 * wind - .095 * rise + (finish - wind) * .81 * transfer) * (1 - .78 * ready);
  // Start dropping into the pendulum swing while the ball is still high.
  const earlyDrop = wind < -1.5 ? (smoothPendulum ? .054 : .082) * Math.sin(Math.PI * phase(-.34,0))**2 : 0;
  const crouch = isAxe ? .09 + .06 * (1 - phase(-.21,-.055)) + (drop - .09) * sink : drop - .09 * rise + .115 * sink + earlyDrop;
  const weight = (-.065 * rise + .158 * transfer) * (1 - ready);
  const footYaw = wind * .54;
  // The left foot takes the weight through contact. The rear foot steps
  // out first, then the front foot comes back into a wider ready stance.
  const rightStep = phase(.12,.34);
  const leftStep = phase(.34,.55);
  const rootX = offset;
  const rootZ = -TABLE_HALF_LENGTH - depth;
  const recoverX = -.24 * rootX;
  return {
    rightStep, leftStep, recoverX,
    dt, isAxe, smoothPendulum, load, drive, follow, ready, chestYaw, hipYaw, rootX, rootZ,
    lean: MathUtils.lerp(lean + .11 - .39 * rise + .44 * sink, .39, unwind),
    tilt: (isAxe ? .32 * sink : .07 * rise - .19 * release) * (1 - ready),
    drop: MathUtils.lerp(crouch, .13, unwind),
    shift: weight * Math.cos(footYaw) + recoverX * ready - (isAxe ? .13 * (1 - unwind) : 0),
    advance: -weight * Math.sin(footYaw),
    spread: isAxe ? .34 : .265,
    footYaw,
  };
}


// Shared with the renderer so the physics can sample the Xbot without loading WebGL.
// Xbot bind translations in metres, from Hips to the right glenohumeral joint.
export function torso(m: ReturnType<typeof motion>) {
  const { lean, hipYaw, chestYaw, tilt, load, follow, drive, ready } = m;
  const spine = new Euler(lean*.39/3, (chestYaw-hipYaw)/3, tilt/3, 'YXZ');
  const hips = new Euler(lean*.61, 0, 0, 'YXZ');
  const clavicle = new Euler(0, (-.19*load+.52*drive)*(1-ready), -(m.isAxe ? .12 : .16)*load*(1-follow), 'YXZ');
  const root = new Vector3(m.rootX+m.shift, -.76-m.drop, m.rootZ+m.advance);
  const position = root.clone();
  const rotation = new Quaternion().setFromAxisAngle(new Vector3(0,1,0), hipYaw);
  function link(x:number,y:number,z:number, angles?: Euler) {
    position.add(new Vector3(x,y,z).applyQuaternion(rotation));
    if (angles) rotation.multiply(new Quaternion().setFromEuler(angles));
  }
  link(0,1.0399147,.020761,hips);
  link(0,.101816,.001315,spine);
  link(0,.100835,-.010008,spine);
  link(0,.091,-.013734,spine);
  link(-.0457,.109462,-.02628,clavicle);
  link(-.105928,-.005248,-.022321);
  return { root, hips, spine, clavicle, shoulder: position };
}
