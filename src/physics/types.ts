export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type RubberType = 'inverted' | 'short_pips' | 'long_pips' | 'antispin';

export interface RubberSpec {
  id: RubberType;
  name: string;
  shortName: string;
  description: string;
  /** Normal coefficient of restitution e_n */
  restitution: number;
  /** Sliding friction coefficient μ between 40mm poly ball and rubber */
  friction: number;
  /** Tangential shear elasticity e_t of topsheet + sponge (Rod Cross model) */
  tangentialRestitution: number;
}

export type SpinLevel = 'soft' | 'normal' | 'strong';

export interface ServePreset {
  spinLevel?: SpinLevel;
  id: string;
  name: string;
  category: 'basic' | 'combined' | 'advanced';
  shortTag: string;
  description: string;
  howToRead: string;
  returnTip: string;
  /** Initial serve position on far side (meters) */
  startPos: Vec3;
  /** Initial velocity (m/s) */
  startVel: Vec3;
  /** Initial angular velocity ω in rad/s (x: +top/-back, y: +left-kick/-right-kick, z: corkscrew) */
  startSpin: Vec3;
  /** Server racket orientation for visual cue (degrees) */
  serverRacketPitch: number;
  serverRacketYaw: number;
  /** Ideal receiver contact Z coordinate (meters, on near side 0..1.55) */
  contactZ: number;
}

export interface ReceiverConfig {
  /** Vertical tilt in degrees: + opens face upward (vs backspin), - closes face downward (vs topspin) */
  pitchDeg: number;
  /** Horizontal angle in degrees: + aims toward receiver's right (+X), - aims toward receiver's left (-X) */
  yawDeg: number;
  /** Forward push/drive speed along -Z (m/s, 0 = passive block) */
  forwardSpeed: number;
  /** Vertical brush speed along Y (m/s, + = upward brush/loop, - = downward chop) */
  verticalBrush: number;
  /** Rubber type on receiver's racket */
  rubber: RubberType;
}

export type TrajectoryPhase =
  | 'serve_toss'         // Ball toss before racket strike
  | 'serve_dwell'        // Rubber-on-ball dwell phase (ball compresses, accelerates & spins up smoothly!)
  | 'serve_flight_1'     // From server racket to server's table bounce
  | 'serve_flight_2'     // After server bounce, over net to receiver's table bounce
  | 'serve_after_bounce' // After receiver's table bounce up to receiver's racket contact
  | 'return_flight'      // After receiver's racket contact toward opponent's side
  | 'return_after_bounce' // After landing on opponent's table (if IN)
  | 'ended';

export interface SimSample {
  t: number;
  pos: Vec3;
  vel: Vec3;
  spin: Vec3;
  /** Exact integrated cumulative rotation angle ∫|ω|dt (radians) for silky-smooth ball visuals */
  spinAngle: number;
  phase: TrajectoryPhase;
}

export type ReturnOutcome =
  | 'in'          // Landed cleanly on opponent's table
  | 'net'         // Hit the net
  | 'long'        // Flew past opponent's end line
  | 'wide_left'   // Missed opponent's table to the left (-X)
  | 'wide_right'  // Missed opponent's table to the right (+X)
  | 'short';      // Bounced on receiver's own side / didn't reach net

export interface SimulationResult {
  samples: SimSample[];
  totalTime: number;
  /** Time of key events for timeline markers */
  events: {
    serveHitTime: number;
    serverBounceTime: number | null;
    receiverBounceTime: number | null;
    contactTime: number | null;
    returnBounceTime: number | null;
    netHitTime: number | null;
  };
  /** Exact state right before and right after receiver racket contact */
  contact: {
    pos: Vec3;
    velBefore: Vec3;
    spinBefore: Vec3;
    velAfter: Vec3;
    spinAfter: Vec3;
    racketNormal: Vec3;
    spinDeflection: Vec3; // Velocity change relative to the same contact without incoming spin
  } | null;
  outcome: ReturnOutcome;
  landingPos: Vec3 | null;
  /** Optional reference trajectory of the exact same launch with ZERO spin (for visual Magnus comparison) */
  noSpinPoints?: Vec3[];
  /** Human-readable Russian explanation of what happened */
  explanation: string;
}

export type AppMode = 'make_spin' | 'receive' | 'training';

export interface MakeSpinConfig {
  /** Racket face vertical tilt (deg): + opens upward, - closes downward */
  pitchDeg: number;
  /** Racket face horizontal turn (deg): + aims right (+X), - aims left (-X) */
  yawDeg: number;
  /** Swing direction elevation (deg): -45 downward chop .. 0 flat .. +45 upward brush */
  swingElevationDeg: number;
  /** Swing direction horizontal angle (deg): -60 left .. 0 straight .. +60 right */
  swingAzimuthDeg: number;
  /** Racket swing speed (m/s) */
  swingSpeed: number;
  /** Rubber type on your racket */
  rubber: RubberType;
  /** Which side of the table the forearm extends toward ('left' = -X, 'right' = +X) */
  armSide?: 'left' | 'right';
}

export interface MakeSpinPreset {
  id: string;
  name: string;
  description: string;
  brushHint: string;
  startPos: Vec3;
  /** Ideal close-up camera offset relative to startPos to clearly see the brush & spin */
  cameraOffset: Vec3;
  config: Omit<MakeSpinConfig, 'rubber'>;
}

export interface FanTrajectory {
  pitchDeg: number;
  yawDeg: number;
  outcome: ReturnOutcome;
  points: Vec3[];
}
