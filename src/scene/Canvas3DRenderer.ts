import { ServerCharacter } from './ServerCharacter';
import { drawPlayer } from './canvasPlayer';
import {
  BALL_RADIUS,
  NET_HEIGHT,
  NET_OVERHANG,
  TABLE_HALF_LENGTH,
  TABLE_HALF_WIDTH,
} from '../physics/serves';
import { getRacketNormal, sampleAtTime } from '../physics/simulation';
import type {
  FanTrajectory,
  MakeSpinConfig,
  ReceiverConfig,
  ServePreset,
  SimulationResult,
  Vec3,
} from '../physics/types';
import { computeMakeSpinArmPose, computeServerArmPose, type ServerArmPose } from './opponentPose';
import type { CameraPreset, SceneVisualOptions } from './TableTennisScene';

interface Projected {
  x: number;
  y: number;
  depth: number;
  scale: number;
  visible: boolean;
}

export interface RacketDragCallback {
  (deltaPitchDeg: number, deltaYawDeg: number): void;
}

/**
 * High-FPS 3D projection renderer using HTML5 Canvas 2D.
 * Includes animated 3D opponent, 3D labels, and direct mouse drag on the receiver's racket.
 */
export class Canvas3DRenderer {
  private readonly character = new ServerCharacter();
  private container: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private resizeObserver: ResizeObserver;
  private rafId = 0;

  // Spherical orbit camera
  private target: Vec3 = { x: 0, y: 0.16, z: -0.08 };
  private yaw = 0.42;
  private pitch = 0.34;
  private distance = 3.25;

  // Pointer drag state
  private dragging: 'orbit' | 'pan' | 'racket' | null = null;
  private hoveringRacket = false;
  private lastMouse = { x: 0, y: 0 };
  private receiverScreenHit: { x: number; y: number; r: number } | null = null;
  private onRacketDrag: RacketDragCallback | null = null;

  // Simulation state
  private serve: ServePreset | null = null;
  private config: ReceiverConfig | null = null;
  private makeSpin: { startPos: Vec3; config: MakeSpinConfig; presetId?: string } | null = null;
  private sim: SimulationResult | null = null;
  private fan: FanTrajectory[] = [];
  private currentTime = 0;
  private visualOptions: SceneVisualOptions = {
    showFan: true,
    showSpinVectors: true,
    showServerRacket: true,
    showRacketOutline: true,
    showNoSpinGhost: true,
    mouseMode: 'camera',
  };

  constructor(container: HTMLElement, onRacketDrag?: RacketDragCallback) {
    this.container = container;
    this.onRacketDrag = onRacketDrag ?? null;

    this.canvas = document.createElement('canvas');
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.display = 'block';
    this.canvas.style.cursor = 'grab';
    container.appendChild(this.canvas);

    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;

    this.bindEvents();
    this.handleResize();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.setCameraPreset('receiver');
    this.animate();
  }

  private bindEvents(): void {
    this.canvas.style.touchAction = 'none';
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
  }

  private onContextMenu = (e: MouseEvent) => e.preventDefault();

  private isOverReceiverRacket(clientX: number, clientY: number): boolean {
    if (!this.receiverScreenHit || !this.visualOptions.showRacketOutline) return false;
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const d = Math.hypot(x - this.receiverScreenHit.x, y - this.receiverScreenHit.y);
    return d <= Math.max(36, this.receiverScreenHit.r + 16);
  }

  private onPointerDown = (e: PointerEvent) => {
    if (!e.isPrimary) return;
    this.lastMouse = { x: e.clientX, y: e.clientY };
    if (
      e.button === 0 &&
      this.onRacketDrag &&
      this.visualOptions.mouseMode === 'racket'
    ) {
      this.dragging = 'racket';
      this.canvas.style.cursor = 'grabbing';
      return;
    }
    this.dragging = e.button === 2 ? 'pan' : 'orbit';
    this.canvas.style.cursor = 'grabbing';
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.dragging) {
      this.canvas.style.cursor = this.visualOptions.mouseMode === 'racket' ? 'move' : 'grab';
      return;
    }

    const dx = e.clientX - this.lastMouse.x;
    const dy = e.clientY - this.lastMouse.y;
    this.lastMouse = { x: e.clientX, y: e.clientY };

    if (this.dragging === 'racket') {
      // Dragging UP opens racket (+pitch), dragging RIGHT turns racket right (+yaw)
      this.onRacketDrag?.(-dy * 0.42, dx * 0.42);
    } else if (this.dragging === 'orbit') {
      this.yaw -= dx * 0.007;
      this.pitch = Math.max(0.05, Math.min(1.48, this.pitch + dy * 0.006));
    } else {
      const panSpeed = this.distance * 0.0014;
      const cosY = Math.cos(this.yaw);
      const sinY = Math.sin(this.yaw);
      this.target.x -= dx * panSpeed * cosY;
      this.target.z += dx * panSpeed * sinY;
      this.target.y += dy * panSpeed;
    }
  };

  private onPointerUp = () => {
    this.dragging = null;
    this.canvas.style.cursor = this.hoveringRacket ? 'move' : 'grab';
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.distance = Math.max(0.7, Math.min(7.2, this.distance * (1 + e.deltaY * 0.001)));
  };

  public setVisualOptions(opts: Partial<SceneVisualOptions>): void {
    this.visualOptions = { ...this.visualOptions, ...opts };
    this.canvas.style.cursor = this.visualOptions.mouseMode === 'racket' ? 'move' : 'grab';
  }

  public updateSimulation(
    serve: ServePreset,
    config: ReceiverConfig,
    sim: SimulationResult,
    fan: FanTrajectory[]
  ): void {
    this.makeSpin = null;
    this.serve = serve;
    this.config = config;
    this.sim = sim;
    this.fan = fan;
  }

  public updateMakeSpin(
    startPos: Vec3,
    config: MakeSpinConfig,
    sim: SimulationResult,
    presetId?: string
  ): void {
    this.serve = null;
    this.config = null;
    this.makeSpin = { startPos: { ...startPos }, config: { ...config }, presetId };
    this.sim = sim;
    this.fan = [];
  }

  public setTime(t: number): void {
    this.currentTime = t;
  }

  public setCameraFocus(target: Vec3, offset: Vec3): void {
    this.target = { x: target.x, y: target.y, z: target.z };
    const dist = Math.hypot(offset.x, offset.y, offset.z) || 0.75;
    this.distance = Math.max(0.6, Math.min(4.0, dist));
    this.pitch = Math.max(0.08, Math.min(1.4, Math.asin(offset.y / dist)));
    this.yaw = Math.atan2(offset.x, offset.z);
  }

  public setCameraPreset(preset: CameraPreset): void {
    switch (preset) {
      case 'receiver':
        this.target = { x: 0, y: 0.16, z: -0.08 };
        this.yaw = 0.42;
        this.pitch = 0.34;
        this.distance = 3.25;
        break;
      case 'opponent': {
        const s = this.serve?.startPos ?? { x: -0.2, y: 0.34, z: -1.34 };
        this.target = { x: s.x, y: 0.36, z: -1.55 };
        this.yaw = 0.32;
        this.pitch = 0.24;
        this.distance = 1.65;
        break;
      }
      case 'side':
        this.target = { x: 0, y: 0.16, z: -0.05 };
        this.yaw = 1.48;
        this.pitch = 0.26;
        this.distance = 3.05;
        break;
      case 'top':
        this.target = { x: 0, y: 0, z: -0.1 };
        this.yaw = 0;
        this.pitch = 1.45;
        this.distance = 3.75;
        break;
      case 'contact': {
        const c = this.sim?.contact?.pos ?? { x: 0, y: 0.22, z: 1.32 };
        this.target = { ...c };
        this.yaw = 0.65;
        this.pitch = 0.30;
        this.distance = 1.15;
        break;
      }
    }
  }

  private getCameraBasis() {
    const camPos: Vec3 = {
      x: this.target.x + this.distance * Math.cos(this.pitch) * Math.sin(this.yaw),
      y: this.target.y + this.distance * Math.sin(this.pitch),
      z: this.target.z + this.distance * Math.cos(this.pitch) * Math.cos(this.yaw),
    };
    const fx = this.target.x - camPos.x;
    const fy = this.target.y - camPos.y;
    const fz = this.target.z - camPos.z;
    const fl = Math.hypot(fx, fy, fz) || 1;
    const fwd: Vec3 = { x: fx / fl, y: fy / fl, z: fz / fl };

    const rx = -fwd.z;
    const rz = fwd.x;
    const rl = Math.hypot(rx, rz) || 1;
    const right: Vec3 = { x: rx / rl, y: 0, z: rz / rl };

    const up: Vec3 = {
      x: right.y * fwd.z - right.z * fwd.y,
      y: right.z * fwd.x - right.x * fwd.z,
      z: right.x * fwd.y - right.y * fwd.x,
    };

    return { camPos, fwd, right, up };
  }

  private project(
    p: Vec3,
    basis: ReturnType<Canvas3DRenderer['getCameraBasis']>,
    w: number,
    h: number
  ): Projected {
    const dx = p.x - basis.camPos.x;
    const dy = p.y - basis.camPos.y;
    const dz = p.z - basis.camPos.z;

    const zCam = dx * basis.fwd.x + dy * basis.fwd.y + dz * basis.fwd.z;
    if (zCam <= 0.08) {
      return { x: 0, y: 0, depth: zCam, scale: 0, visible: false };
    }
    const xCam = dx * basis.right.x + dy * basis.right.y + dz * basis.right.z;
    const yCam = dx * basis.up.x + dy * basis.up.y + dz * basis.up.z;

    const fovScale = h / (2 * Math.tan((42 * Math.PI) / 360));
    const scale = fovScale / zCam;

    return {
      x: w * 0.5 + xCam * scale,
      y: h * 0.5 - yCam * scale,
      depth: zCam,
      scale,
      visible: true,
    };
  }

  private handleResize(): void {
    const w = this.container.clientWidth || 800;
    const h = this.container.clientHeight || 500;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    this.render();
  };

  private render(): void {
    const w = this.container.clientWidth || 800;
    const h = this.container.clientHeight || 500;
    const ctx = this.ctx;

    const bg = ctx.createRadialGradient(w * 0.5, h * 0.42, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    bg.addColorStop(0, '#10192b');
    bg.addColorStop(1, '#070b14');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const basis = this.getCameraBasis();
    const proj = (p: Vec3) => this.project(p, basis, w, h);

    // 1. Floor grid
    this.drawFloorGrid(ctx, proj);

    // 2. Animated Serving Arm on FAR side (opponent in receive mode)
    let servingBadgeProj: Projected | null = null;
    if (!this.makeSpin && this.visualOptions.showServerRacket && this.serve) {
      const target = computeServerArmPose(this.serve, this.currentTime);
      const pose = this.character.update(this.serve, target, this.currentTime);
      if (this.character.ready) drawPlayer(ctx, proj, this.character);
      servingBadgeProj = this.drawServingArm(ctx, proj, pose, false, basis.camPos);
    }

    // 3. Table
    this.drawTable(ctx, proj);

    // 4. Bounce rings
    if (this.sim) this.drawMarkers(ctx, proj, this.sim);

    // 5. Net
    this.drawNet(ctx, proj);

    // 6. 3D Trajectory Fan
    if (this.visualOptions.showFan && this.fan.length >= 2) {
      this.drawTrajectoryFan(ctx, proj, this.fan);
    }

    // 7. Serve & Return trajectories
    if (this.sim) {
      this.drawTrajectories(ctx, proj, this.sim);
    }

    // 8. Near-side arm (YOUR serving arm in Make-the-Spin mode, drawn IN FRONT of table!)
    if (this.makeSpin) {
      servingBadgeProj = this.drawServingArm(
        ctx,
        proj,
        computeMakeSpinArmPose(
          this.makeSpin.startPos,
          this.makeSpin.config,
          this.currentTime,
          this.makeSpin.presetId
        ),
        true, basis.camPos
      );
    }

    // 8b. Receiver racket & arrows at contact point (Receive/Training mode)
    let receiverHit: { x: number; y: number; r: number } | null = null;
    if (this.sim?.contact && this.config) {
      if (this.visualOptions.showRacketOutline) {
        receiverHit = this.drawReceiverRacket(ctx, proj, this.sim.contact.pos, this.config);
      }
      if (this.visualOptions.showSpinVectors) {
        const c = this.sim.contact;
        const n = getRacketNormal(this.config.pitchDeg, this.config.yawDeg);
        this.drawArrow3D(
          ctx,
          proj,
          c.pos,
          { x: c.pos.x + n.x * 0.28, y: c.pos.y + n.y * 0.28, z: c.pos.z + n.z * 0.28 },
          '#facc15',
          2.8
        );
        const d = c.spinDeflection;
        const dLen = Math.hypot(d.x, d.y, d.z);
        if (dLen > 0.12) {
          const s = Math.min(0.36, 0.08 + dLen * 0.14) / dLen;
          this.drawArrow3D(
            ctx,
            proj,
            c.pos,
            { x: c.pos.x + d.x * s, y: c.pos.y + d.y * s, z: c.pos.z + d.z * s },
            '#f43f5e',
            2.6
          );
        }
      }
    }

    this.receiverScreenHit = receiverHit;

    // 9. Animated 3D spinning ball + spin arrows
    if (this.sim) {
      this.drawBallAndSpin(ctx, proj, this.sim);
    }

    // 10. Clear 3D-anchored player badges
    if (servingBadgeProj?.visible) {
      this.drawBadge(
        ctx,
        servingBadgeProj.x,
        servingBadgeProj.y - 26,
        this.visualOptions.lang === 'en'
          ? (this.makeSpin ? 'YOU · making spin' : 'OPPONENT · serves')
          : (this.makeSpin ? 'ВЫ · делаете спин' : 'СОПЕРНИК · подаёт'),
        this.makeSpin ? '#38bdf8' : '#ef4444'
      );
    }
    if (receiverHit) {
      const isRacketMode = this.visualOptions.mouseMode === 'racket';
      const label = isRacketMode
        ? 'ВЫ · тяните мышкой для поворота'
        : this.visualOptions.lang === 'en'
          ? 'YOU · your racket'
          : 'ВЫ · ваша ракетка';
      this.drawBadge(
        ctx,
        receiverHit.x,
        receiverHit.y + Math.max(32, receiverHit.r + 18),
        label,
        isRacketMode ? '#facc15' : '#38bdf8'
      );
    }
  }

  private drawBadge(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    text: string,
    accent: string
  ): void {
    ctx.save();
    ctx.font = '600 11.5px Inter, system-ui, sans-serif';
    const padX = 9;
    const textW = ctx.measureText(text).width;
    const boxW = textW + padX * 2 + 10;
    const boxH = 22;
    const bx = x - boxW / 2;
    const by = y - boxH / 2;

    ctx.fillStyle = 'rgba(11, 18, 32, 0.86)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 99);
    ctx.fill();
    ctx.stroke();

    // Accent dot
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(bx + 10, y, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f1f5f9';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + 18, y + 0.5);
    ctx.restore();
  }

  private drawPoly(
    ctx: CanvasRenderingContext2D,
    pts: Projected[],
    fill?: string,
    stroke?: string,
    lineWidth = 1
  ): void {
    if (pts.some((p) => !p.visible)) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }

  private drawLine3D(
    ctx: CanvasRenderingContext2D,
    proj: (p: Vec3) => Projected,
    a: Vec3,
    b: Vec3,
    color: string,
    width = 1.5
  ): void {
    const pa = proj(a);
    const pb = proj(b);
    if (!pa.visible || !pb.visible) return;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  private drawLimb(
    ctx: CanvasRenderingContext2D,
    proj: (p: Vec3) => Projected,
    a: Vec3,
    b: Vec3,
    color: string,
    worldRadius: number
  ): void {
    const pa = proj(a);
    const pb = proj(b);
    if (!pa.visible || !pb.visible) return;
    const avgScale = (pa.scale + pb.scale) * 0.5;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(4, worldRadius * 2 * avgScale);
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  private drawArrow3D(
    ctx: CanvasRenderingContext2D,
    proj: (p: Vec3) => Projected,
    a: Vec3,
    b: Vec3,
    color: string,
    width = 2.4
  ): void {
    const pa = proj(a);
    const pb = proj(b);
    if (!pa.visible || !pb.visible) return;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.stroke();

    const angle = Math.atan2(pb.y - pa.y, pb.x - pa.x);
    const head = 9;
    ctx.beginPath();
    ctx.moveTo(pb.x, pb.y);
    ctx.lineTo(pb.x - head * Math.cos(angle - 0.45), pb.y - head * Math.sin(angle - 0.45));
    ctx.lineTo(pb.x - head * Math.cos(angle + 0.45), pb.y - head * Math.sin(angle + 0.45));
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  private drawServingArm(
    ctx: CanvasRenderingContext2D,
    proj: (p: Vec3) => Projected,
    pose: ServerArmPose,
    isSelfServe: boolean,
    camera: Vec3
  ): Projected {
    // Full smooth white swing arc (just like spin-bench!)
    if (pose.fullSwingArc.length >= 2) {
      ctx.beginPath();
      let started = false;
      for (const pt of pose.fullSwingArc) {
        const sp = proj(pt);
        if (!sp.visible) continue;
        if (!started) {
          ctx.moveTo(sp.x, sp.y);
          started = true;
        } else ctx.lineTo(sp.x, sp.y);
      }
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }

    // Yellow brush direction arrow at contact point
    if (this.visualOptions.showSpinVectors) {
      this.drawArrow3D(
        ctx,
        proj,
        pose.contactPoint,
        {
          x: pose.contactPoint.x + pose.brushDir.x * 0.22,
          y: pose.contactPoint.y + pose.brushDir.y * 0.22,
          z: pose.contactPoint.z + pose.brushDir.z * 0.22,
        },
        '#facc15',
        2.6
      );
    }

    if (isSelfServe || !this.character.ready) {
      // Sleek forearm (blue sleeve for YOU, red sleeve for opponent)
      const midArm: Vec3 = {
        x: pose.wristPos.x + (pose.forearmEnd.x - pose.wristPos.x) * 0.42,
        y: pose.wristPos.y + (pose.forearmEnd.y - pose.wristPos.y) * 0.42,
        z: pose.wristPos.z + (pose.forearmEnd.z - pose.wristPos.z) * 0.42,
      };
      this.drawLimb(ctx, proj, pose.forearmEnd, midArm, isSelfServe ? '#2563eb' : '#dc2626', 0.042);
      this.drawLimb(ctx, proj, midArm, pose.wristPos, '#e5b290', 0.032);
      this.drawLimb(ctx, proj, pose.wristPos, pose.handPos, '#e5b290', 0.036);
    }

    const { racketCenter: center, racketNormal: n } = pose;
    const front = (camera.x-center.x)*n.x + (camera.y-center.y)*n.y + (camera.z-center.z)*n.z >= 0;
    this.drawPaddle(
      ctx,
      proj,
      pose.racketCenter,
      pose.racketNormal,
      front ? '#dc2626' : '#22242b',
      '#e9bd89',
      isSelfServe ? 1 : -1,
      pose.handleDir
    );

    if (!isSelfServe && this.character.ready) {
      // Fingers wrap over the shaft. Keep the blade face clear.
      for (const finger of ['Middle', 'Ring', 'Pinky']) {
        const a = this.character.point('RightHand' + finger + '1');
        const b = this.character.point('RightHand' + finger + '3');
        this.drawLimb(ctx, proj, a, b, '#5664bb', .009);
      }
    }
    return proj({
      x: pose.contactPoint.x,
      y: !isSelfServe && this.character.ready ? 1.06 : pose.contactPoint.y + 0.30,
      z: pose.contactPoint.z + (isSelfServe ? 0.08 : -0.08),
    });
  }

  private drawFloorGrid(ctx: CanvasRenderingContext2D, proj: (p: Vec3) => Projected): void {
    const y = -0.76;
    for (let i = -3; i <= 3; i++) {
      this.drawLine3D(ctx, proj, { x: i * 0.75, y, z: -2.6 }, { x: i * 0.75, y, z: 2.6 }, 'rgba(30,41,59,0.45)', 1);
      this.drawLine3D(ctx, proj, { x: -2.6, y, z: i * 0.75 }, { x: 2.6, y, z: i * 0.75 }, 'rgba(30,41,59,0.45)', 1);
    }
  }

  private drawTable(ctx: CanvasRenderingContext2D, proj: (p: Vec3) => Projected): void {
    const hw = TABLE_HALF_WIDTH;
    const hl = TABLE_HALF_LENGTH;

    const legOffsets: [number, number][] = [
      [-hw + 0.14, -hl + 0.22],
      [hw - 0.14, -hl + 0.22],
      [-hw + 0.14, hl - 0.22],
      [hw - 0.14, hl - 0.22],
    ];
    for (const [lx, lz] of legOffsets) {
      this.drawLine3D(ctx, proj, { x: lx, y: -0.04, z: lz }, { x: lx, y: -0.76, z: lz }, '#1e293b', 6);
    }

    const thick = -0.042;
    this.drawPoly(
      ctx,
      [proj({ x: -hw, y: 0, z: hl }), proj({ x: hw, y: 0, z: hl }), proj({ x: hw, y: thick, z: hl }), proj({ x: -hw, y: thick, z: hl })],
      '#0f172a'
    );
    this.drawPoly(
      ctx,
      [proj({ x: hw, y: 0, z: -hl }), proj({ x: hw, y: 0, z: hl }), proj({ x: hw, y: thick, z: hl }), proj({ x: hw, y: thick, z: -hl })],
      '#0b1220'
    );
    this.drawPoly(
      ctx,
      [proj({ x: -hw, y: 0, z: -hl }), proj({ x: -hw, y: 0, z: hl }), proj({ x: -hw, y: thick, z: hl }), proj({ x: -hw, y: thick, z: -hl })],
      '#0b1220'
    );

    const corners = [
      proj({ x: -hw, y: 0, z: -hl }),
      proj({ x: hw, y: 0, z: -hl }),
      proj({ x: hw, y: 0, z: hl }),
      proj({ x: -hw, y: 0, z: hl }),
    ];
    this.drawPoly(ctx, corners, '#1554b3', '#f8fafc', 2.4);

    this.drawLine3D(ctx, proj, { x: 0, y: 0.001, z: -hl }, { x: 0, y: 0.001, z: hl }, 'rgba(248,250,252,0.85)', 1.5);
  }

  private drawNet(ctx: CanvasRenderingContext2D, proj: (p: Vec3) => Projected): void {
    const nw = TABLE_HALF_WIDTH + NET_OVERHANG;
    const nh = NET_HEIGHT;

    this.drawPoly(
      ctx,
      [proj({ x: -nw, y: 0, z: 0 }), proj({ x: nw, y: 0, z: 0 }), proj({ x: nw, y: nh, z: 0 }), proj({ x: -nw, y: nh, z: 0 })],
      'rgba(15, 23, 42, 0.45)'
    );

    for (let i = 1; i < 24; i++) {
      const x = -nw + (i / 24) * nw * 2;
      this.drawLine3D(ctx, proj, { x, y: 0, z: 0 }, { x, y: nh, z: 0 }, 'rgba(203, 213, 225, 0.25)', 1);
    }
    for (let j = 1; j < 4; j++) {
      const y = (j / 4) * nh;
      this.drawLine3D(ctx, proj, { x: -nw, y, z: 0 }, { x: nw, y, z: 0 }, 'rgba(203, 213, 225, 0.25)', 1);
    }

    this.drawLine3D(ctx, proj, { x: -nw, y: nh, z: 0 }, { x: nw, y: nh, z: 0 }, '#f8fafc', 3.2);
    this.drawLine3D(ctx, proj, { x: -nw, y: 0, z: 0 }, { x: -nw, y: nh + 0.015, z: 0 }, '#0f172a', 4);
    this.drawLine3D(ctx, proj, { x: nw, y: 0, z: 0 }, { x: nw, y: nh + 0.015, z: 0 }, '#0f172a', 4);
  }

  private drawMarkers(
    ctx: CanvasRenderingContext2D,
    proj: (p: Vec3) => Projected,
    sim: SimulationResult
  ): void {
    const drawRing = (pos: Vec3, color: string, r = 0.05) => {
      const pts: Projected[] = [];
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        pts.push(proj({ x: pos.x + Math.cos(a) * r, y: 0.003, z: pos.z + Math.sin(a) * r }));
      }
      this.drawPoly(ctx, pts, `${color}33`, color, 2);
    };

    if (sim.events.serverBounceTime !== null) {
      drawRing(sampleAtTime(sim, sim.events.serverBounceTime).pos, '#34d399', 0.042);
    }
    if (sim.events.receiverBounceTime !== null) {
      drawRing(sampleAtTime(sim, sim.events.receiverBounceTime).pos, '#34d399', 0.048);
    }
    if (sim.landingPos && sim.outcome === 'in') {
      drawRing(sim.landingPos, '#f59e0b', 0.068);
    } else if (sim.landingPos && sim.outcome !== 'net') {
      drawRing({ x: sim.landingPos.x, y: 0.003, z: sim.landingPos.z }, '#ef4444', 0.056);
    }
  }

  private drawTrajectoryFan(
    ctx: CanvasRenderingContext2D,
    proj: (p: Vec3) => Projected,
    fan: FanTrajectory[]
  ): void {
    const N = 28;
    const rows: Projected[][] = [];
    for (const f of fan) {
      const row: Projected[] = [];
      for (let k = 0; k < N; k++) {
        const idx = Math.min(f.points.length - 1, Math.round((k / (N - 1)) * (f.points.length - 1)));
        row.push(proj(f.points[idx]));
      }
      rows.push(row);
    }

    for (let i = 0; i < rows.length - 1; i++) {
      const isIn = fan[i].outcome === 'in' || fan[i + 1].outcome === 'in';
      const fill = isIn ? 'rgba(56, 189, 248, 0.22)' : 'rgba(139, 92, 246, 0.20)';
      for (let j = 0; j < N - 1; j++) {
        this.drawPoly(ctx, [rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]], fill);
      }
    }

    for (const idx of [0, rows.length - 1]) {
      const row = rows[idx];
      ctx.beginPath();
      let started = false;
      for (const p of row) {
        if (!p.visible) continue;
        if (!started) {
          ctx.moveTo(p.x, p.y);
          started = true;
        } else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = fan[idx].outcome === 'in' ? 'rgba(56, 189, 248, 0.65)' : 'rgba(168, 85, 247, 0.65)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  private drawTrajectories(
    ctx: CanvasRenderingContext2D,
    proj: (p: Vec3) => Projected,
    sim: SimulationResult
  ): void {
    const drawCurve = (pts: Vec3[], color: string, width: number) => {
      if (pts.length < 2) return;
      ctx.beginPath();
      let started = false;
      for (const p of pts) {
        const sp = proj(p);
        if (!sp.visible) continue;
        if (!started) {
          ctx.moveTo(sp.x, sp.y);
          started = true;
        } else ctx.lineTo(sp.x, sp.y);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    };

    const servePts: Vec3[] = [];
    const returnPts: Vec3[] = [];
    for (const s of sim.samples) {
      if (s.phase === 'serve_toss' || s.phase === 'serve_dwell') continue;
      if (
        s.phase === 'serve_flight_1' ||
        s.phase === 'serve_flight_2' ||
        s.phase === 'serve_after_bounce'
      ) {
        servePts.push(s.pos);
      } else {
        if (returnPts.length === 0 && servePts.length > 0) {
          returnPts.push(servePts[servePts.length - 1]);
        }
        returnPts.push(s.pos);
      }
    }

    // Ghost no-spin reference trajectory (dashed gray)
    if (this.visualOptions.showNoSpinGhost && sim.noSpinPoints && sim.noSpinPoints.length >= 2) {
      ctx.save();
      ctx.setLineDash([6, 5]);
      drawCurve(sim.noSpinPoints, 'rgba(148, 163, 184, 0.65)', 2.0);
      ctx.restore();
    }

    drawCurve(servePts, '#34d399', 2.8);
    if (!this.visualOptions.hideReturnPreview) {
      drawCurve(returnPts, sim.outcome === 'in' ? '#f59e0b' : '#ef4444', 3.6);
    }
  }

  /**
   * Draw an oval table tennis paddle with a natural sideways-angled handle
   * so it NEVER dips into the tabletop!
   */
  private drawPaddle(
    ctx: CanvasRenderingContext2D,
    proj: (p: Vec3) => Projected,
    center: Vec3,
    normal: Vec3,
    fill: string,
    stroke: string,
    handleSide: 1 | -1 = 1,
    handle?: Vec3
  ): Projected {
    const upRef: Vec3 = { x: 0, y: 1, z: 0 };
    const rx = upRef.y * normal.z - upRef.z * normal.y;
    const ry = upRef.z * normal.x - upRef.x * normal.z;
    const rz = upRef.x * normal.y - upRef.y * normal.x;
    const rl = Math.hypot(rx, ry, rz) || 1;
    const right: Vec3 = { x: rx / rl, y: ry / rl, z: rz / rl };
    const up: Vec3 = {
      x: normal.y * right.z - normal.z * right.y,
      y: normal.z * right.x - normal.x * right.z,
      z: normal.x * right.y - normal.y * right.x,
    };

    // Blade oval (slightly elevated so bottom rim clears table)
    const safeCenter: Vec3 = {
      x: center.x,
      y: Math.max(0.11, center.y),
      z: center.z,
    };

    const pts: Projected[] = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const lx = Math.cos(a) * 0.082;
      const ly = Math.sin(a) * 0.076;
      pts.push(
        proj({
          x: safeCenter.x + right.x * lx + up.x * ly,
          y: safeCenter.y + right.y * lx + up.y * ly,
          z: safeCenter.z + right.z * lx + up.z * ly,
        })
      );
    }
    this.drawPoly(ctx, pts, fill, stroke, 2.4);

    // Sideways shakehand handle (angled mostly horizontally to the side so it never hits the table)
    const dirX = handle ? handle.x * right.x + handle.z * right.z : handleSide * .92;
    const dirY = handle ? handle.x * up.x + handle.y * up.y + handle.z * up.z : -.38;
    const perpX = -dirY;
    const perpY = dirX;
    const hCorners = [
      { s: 0.072, w: -0.014 },
      { s: 0.072, w: 0.014 },
      { s: 0.168, w: 0.016 },
      { s: 0.168, w: -0.016 },
    ].map(({ s, w }) => {
      const lx = dirX * s + perpX * w;
      const ly = dirY * s + perpY * w;
      return proj({
        x: safeCenter.x + right.x * lx + up.x * ly,
        y: Math.max(0.02, safeCenter.y + right.y * lx + up.y * ly),
        z: safeCenter.z + right.z * lx + up.z * ly,
      });
    });
    this.drawPoly(ctx, hCorners, 'rgba(180, 83, 9, 0.85)', stroke, 1.6);

    return proj(safeCenter);
  }

  private drawReceiverRacket(
    ctx: CanvasRenderingContext2D,
    proj: (p: Vec3) => Projected,
    contactPos: Vec3,
    config: ReceiverConfig
  ): { x: number; y: number; r: number } | null {
    const n = getRacketNormal(config.pitchDeg, config.yawDeg);
    const offset = BALL_RADIUS * 1.4;
    const highlighted = this.visualOptions.mouseMode === 'racket' || this.dragging === 'racket';
    const baseCenter: Vec3 = {
      x: contactPos.x - n.x * offset,
      y: Math.max(0.11, contactPos.y - n.y * offset),
      z: contactPos.z - n.z * offset,
    };

    // Animate receiver racket along its stroke (forwardSpeed + verticalBrush) around contactTime
    const yawRad = (config.yawDeg * Math.PI) / 180;
    const vx = Math.sin(yawRad) * config.forwardSpeed;
    const vy = config.verticalBrush;
    const vz = -Math.cos(yawRad) * config.forwardSpeed;
    const strokeSpeed = Math.hypot(vx, vy, vz);

    let center = baseCenter;
    if (strokeSpeed > 0.15) {
      const halfLen = Math.min(0.28, 0.06 + strokeSpeed * 0.065);
      const dx = (vx / strokeSpeed) * halfLen;
      const dy = (vy / strokeSpeed) * halfLen;
      const dz = (vz / strokeSpeed) * halfLen;

      // Draw crisp cyan stroke path
      this.drawLine3D(
        ctx,
        proj,
        { x: baseCenter.x - dx, y: Math.max(0.05, baseCenter.y - dy), z: baseCenter.z - dz },
        { x: baseCenter.x + dx, y: Math.max(0.05, baseCenter.y + dy), z: baseCenter.z + dz },
        'rgba(103, 232, 249, 0.72)',
        2.2
      );

      if (this.sim?.events.contactTime !== null && this.sim?.events.contactTime !== undefined) {
        const raw = Math.max(-1, Math.min(1, (this.currentTime - this.sim.events.contactTime) / 0.24));
        const s = Math.sin(raw * (Math.PI / 2));
        center = {
          x: baseCenter.x + dx * s,
          y: Math.max(0.08, baseCenter.y + dy * s),
          z: baseCenter.z + dz * s,
        };
      }
    }

    const pCenter = this.drawPaddle(
      ctx,
      proj,
      center,
      n,
      highlighted ? 'rgba(56, 189, 248, 0.52)' : 'rgba(56, 189, 248, 0.34)',
      highlighted ? '#facc15' : '#67e8f9',
      1 // handle points naturally to receiver's right (+X)
    );

    if (pCenter.visible) {
      return {
        x: pCenter.x,
        y: pCenter.y,
        r: Math.max(24, 0.085 * pCenter.scale),
      };
    }
    return null;
  }

  private drawBallAndSpin(
    ctx: CanvasRenderingContext2D,
    proj: (p: Vec3) => Projected,
    sim: SimulationResult
  ): void {
    const sample = sampleAtTime(sim, this.currentTime);
    const p = proj(sample.pos);
    if (!p.visible) return;

    const r = Math.max(5.5, BALL_RADIUS * (this.makeSpin ? 1.55 : 1) * p.scale);

    // Shadow on table
    if (
      Math.abs(sample.pos.x) <= TABLE_HALF_WIDTH &&
      Math.abs(sample.pos.z) <= TABLE_HALF_LENGTH
    ) {
      const sh = proj({ x: sample.pos.x, y: 0.002, z: sample.pos.z });
      if (sh.visible) {
        ctx.beginPath();
        ctx.ellipse(sh.x, sh.y, r * 0.9, r * 0.45, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.fill();
      }
    }

    const spinMag = Math.hypot(sample.spin.x, sample.spin.y, sample.spin.z);
    // Use exact integrated spinAngle (∫|ω|dt) — ZERO spin explosion when spin ramps up at contact!
    const phaseAngle = sample.spinAngle * 0.35;

    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.clip();

    const grad = ctx.createRadialGradient(p.x - r * 0.3, p.y - r * 0.3, r * 0.1, p.x, p.y, r);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = grad;
    ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);

    const bandShift = Math.sin(phaseAngle) * r * 0.7;
    ctx.fillStyle = '#16a34a';
    ctx.beginPath();
    ctx.arc(p.x + bandShift, p.y - r * 0.35, r * 0.65, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.arc(p.x - bandShift, p.y + r * 0.45, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.75)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // 3D Spin axis & curved spin ring
    if (this.visualOptions.showSpinVectors && spinMag > 8) {
      const ax: Vec3 = {
        x: sample.spin.x / spinMag,
        y: sample.spin.y / spinMag,
        z: sample.spin.z / spinMag,
      };
      const axisHalf = 0.068;
      this.drawLine3D(
        ctx,
        proj,
        {
          x: sample.pos.x - ax.x * axisHalf,
          y: sample.pos.y - ax.y * axisHalf,
          z: sample.pos.z - ax.z * axisHalf,
        },
        {
          x: sample.pos.x + ax.x * axisHalf,
          y: sample.pos.y + ax.y * axisHalf,
          z: sample.pos.z + ax.z * axisHalf,
        },
        '#22d3ee',
        2.2
      );

      const ref: Vec3 = Math.abs(ax.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
      const ux = ax.y * ref.z - ax.z * ref.y;
      const uy = ax.z * ref.x - ax.x * ref.z;
      const uz = ax.x * ref.y - ax.y * ref.x;
      const ul = Math.hypot(ux, uy, uz) || 1;
      const u: Vec3 = { x: ux / ul, y: uy / ul, z: uz / ul };
      const v: Vec3 = {
        x: ax.y * u.z - ax.z * u.y,
        y: ax.z * u.x - ax.x * u.z,
        z: ax.x * u.y - ax.y * u.x,
      };

      const ringR = 0.052;
      const steps = 20;
      const ringPts: Projected[] = [];
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 1.5;
        ringPts.push(
          proj({
            x: sample.pos.x + (u.x * Math.cos(a) + v.x * Math.sin(a)) * ringR,
            y: sample.pos.y + (u.y * Math.cos(a) + v.y * Math.sin(a)) * ringR,
            z: sample.pos.z + (u.z * Math.cos(a) + v.z * Math.sin(a)) * ringR,
          })
        );
      }

      ctx.beginPath();
      let started = false;
      for (const rp of ringPts) {
        if (!rp.visible) continue;
        if (!started) {
          ctx.moveTo(rp.x, rp.y);
          started = true;
        } else ctx.lineTo(rp.x, rp.y);
      }
      ctx.strokeStyle = '#2dd4bf';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      const prev = ringPts[ringPts.length - 2];
      const tip = ringPts[ringPts.length - 1];
      if (prev?.visible && tip?.visible) {
        const ang = Math.atan2(tip.y - prev.y, tip.x - prev.x);
        ctx.beginPath();
        ctx.moveTo(tip.x, tip.y);
        ctx.lineTo(tip.x - 8 * Math.cos(ang - 0.5), tip.y - 8 * Math.sin(ang - 0.5));
        ctx.lineTo(tip.x - 8 * Math.cos(ang + 0.5), tip.y - 8 * Math.sin(ang + 0.5));
        ctx.closePath();
        ctx.fillStyle = '#5eead4';
        ctx.fill();
      }
    }
  }

  public dispose(): void {
    this.character.dispose();
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    if (this.canvas.parentNode === this.container) {
      this.container.removeChild(this.canvas);
    }
  }
}
