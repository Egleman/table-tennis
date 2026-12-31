import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  BALL_RADIUS,
  NET_HEIGHT,
  NET_OVERHANG,
  TABLE_HALF_LENGTH,
  TABLE_HALF_WIDTH,
  TABLE_LENGTH,
  TABLE_WIDTH,
} from '../physics/serves';
import {
  CONTACT_DWELL_DURATION,
  getRacketNormal,
  sampleAtTime,
} from '../physics/simulation';
import type {
  FanTrajectory,
  MakeSpinConfig,
  ReceiverConfig,
  ServePreset,
  SimulationResult,
  Vec3,
} from '../physics/types';
import { computeMakeSpinArmPose, computeServerArmPose, type ServerArmPose } from './opponentPose';
import { ServerCharacter } from './ServerCharacter';
import type { RacketDragCallback } from './Canvas3DRenderer';

export type CameraPreset = 'receiver' | 'opponent' | 'side' | 'top' | 'contact';
export type ViewportMouseMode = 'camera' | 'racket';

export interface SceneVisualOptions {
  showFan: boolean;
  showSpinVectors: boolean;
  showServerRacket: boolean;
  showRacketOutline: boolean;
  showNoSpinGhost: boolean;
  hideReturnPreview?: boolean;
  lang?: 'ru' | 'en';
  mouseMode: ViewportMouseMode;
}

interface ServerArmRig {
  group: THREE.Group;
  palm: THREE.Mesh;
  thumb: THREE.Mesh;
  fingers: THREE.Mesh;
  wrist: THREE.Mesh;
  forearmSkin: THREE.Mesh;
  forearmSleeve: THREE.Mesh;
  sleeveMat: THREE.MeshStandardMaterial;
  swingArcLine: THREE.Line;
  brushArrow: THREE.ArrowHelper;
  badgeOpponent: THREE.Sprite;
  badgeSelf: THREE.Sprite;
}

export class TableTennisScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;

  // Dynamic scene groups
  private ballGroup: THREE.Group;
  private ballMesh: THREE.Mesh;
  private spinGroup: THREE.Group;
  private spinAxisMesh: THREE.Mesh;
  private spinRingGroup: THREE.Group;

  private receiverRacketGroup: THREE.Group;
  private receiverBladeMesh!: THREE.Mesh;
  private receiverRimMat!: THREE.MeshBasicMaterial;
  private receiverSwingLine: THREE.Line;
  private receiverBadge: THREE.Sprite;
  private racketNormalArrow: THREE.ArrowHelper;
  private spinDeflectionArrow: THREE.ArrowHelper;
  private serverRacketGroup: THREE.Group;
  private serverArmRig: ServerArmRig;
  private serverCharacter: ServerCharacter;

  private trajectoriesGroup: THREE.Group;
  private fanGroup: THREE.Group;
  private markersGroup: THREE.Group;

  private currentServe: ServePreset | null = null;
  private currentConfig: ReceiverConfig | null = null;
  private currentMakeSpin: { startPos: Vec3; config: MakeSpinConfig; presetId?: string } | null = null;
  private currentSim: SimulationResult | null = null;
  private currentBallQuat = new THREE.Quaternion();
  private lastSampleTime = 0;
  private lastSwingArc?: Vec3[];

  // Direct mouse drag on receiver racket
  private raycaster = new THREE.Raycaster();
  private pointerNDC = new THREE.Vector2();
  private draggingRacket = false;
  private hoveringRacket = false;
  private lastMouse = { x: 0, y: 0 };
  private onRacketDrag: RacketDragCallback | null = null;

  private rafId = 0;
  private resizeObserver: ResizeObserver;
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

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || 800, container.clientHeight || 600);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    container.appendChild(this.renderer.domElement);

    // Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#090d16');
    this.scene.fog = new THREE.FogExp2('#090d16', 0.08);

    // Camera
    this.camera = new THREE.PerspectiveCamera(
      42,
      (container.clientWidth || 800) / (container.clientHeight || 600),
      0.05,
      40
    );

    // Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minDistance = 0.45;
    this.controls.maxDistance = 7.5;

    // Lighting & environment
    this.setupLights();
    this.buildFloor();
    this.buildTable();
    this.buildNet();

    // Dynamic groups
    this.trajectoriesGroup = new THREE.Group();
    this.fanGroup = new THREE.Group();
    this.markersGroup = new THREE.Group();
    this.scene.add(this.trajectoriesGroup, this.fanGroup, this.markersGroup);

    // Ball + Spin visualizer
    this.ballGroup = new THREE.Group();
    this.ballMesh = this.createSpinBallMesh();
    this.ballGroup.add(this.ballMesh);

    this.spinGroup = new THREE.Group();
    const { axisMesh, ringGroup } = this.createSpinVisuals();
    this.spinAxisMesh = axisMesh;
    this.spinRingGroup = ringGroup;
    this.spinGroup.add(this.spinAxisMesh, this.spinRingGroup);
    this.ballGroup.add(this.spinGroup);
    this.scene.add(this.ballGroup);

    // Sleek 3D Opponent Forearm + Hand + Swing Arc (spin-bench style)
    this.serverArmRig = this.createServerArmRig();
    this.scene.add(this.serverArmRig.group);

    // Full-body rigged 3D humanoid opponent (Xbot.glb with dark wireframe grid & 2-bone IK)
    this.serverCharacter = new ServerCharacter(() => {
      if (this.currentServe && !this.currentMakeSpin) {
        this.updateServerArmRig(this.currentServe, this.lastSampleTime);
      }
    });
    this.scene.add(this.serverCharacter.group);

    // Rackets & Receiver badge + receiver swing arc
    this.serverRacketGroup = this.createRacketMesh('solid');
    this.receiverRacketGroup = this.createRacketMesh('holo');
    const recSwingGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    const recSwingMat = new THREE.LineBasicMaterial({
      color: '#67e8f9',
      transparent: true,
      opacity: 0.72,
    });
    this.receiverSwingLine = new THREE.Line(recSwingGeo, recSwingMat);
    this.receiverBadge = this.createBadgeSprite('ВЫ · ваша ракетка', '#38bdf8');
    this.scene.add(
      this.serverRacketGroup,
      this.receiverRacketGroup,
      this.receiverSwingLine,
      this.receiverBadge
    );

    // Vector arrows at receiver contact
    this.racketNormalArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, -1),
      new THREE.Vector3(0, 0, 0),
      0.28,
      0xfacc15,
      0.055,
      0.032
    );
    this.spinDeflectionArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, -1, 0),
      new THREE.Vector3(0, 0, 0),
      0.24,
      0xf43f5e,
      0.05,
      0.028
    );
    this.scene.add(this.racketNormalArrow, this.spinDeflectionArrow);

    this.bindRacketDragEvents();
    this.setCameraPreset('receiver');

    // Resize observer
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.animate();
  }

  private bindRacketDragEvents(): void {
    const dom = this.renderer.domElement;
    dom.style.touchAction = 'none';
    dom.addEventListener('pointerdown', this.onPointerDown, true);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  private hitTestReceiverRacket(clientX: number, clientY: number): boolean {
    if (!this.visualOptions.showRacketOutline || !this.receiverRacketGroup.visible || !this.receiverBladeMesh) {
      return false;
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    // Intersect ONLY the blade mesh (never LineSegments, which have a huge 1m default raycast threshold)
    const hits = this.raycaster.intersectObject(this.receiverBladeMesh, false);
    return hits.length > 0;
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (!e.isPrimary || e.button !== 0 || !this.onRacketDrag) return;
    const shouldDragRacket =
      this.visualOptions.mouseMode === 'racket' ||
      (e.shiftKey && this.hitTestReceiverRacket(e.clientX, e.clientY));
    if (shouldDragRacket) {
      e.stopImmediatePropagation();
      this.draggingRacket = true;
      this.controls.enabled = false;
      this.lastMouse = { x: e.clientX, y: e.clientY };
      this.renderer.domElement.style.cursor = 'grabbing';
      this.receiverRimMat.color.set('#facc15');
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.draggingRacket) {
      const dx = e.clientX - this.lastMouse.x;
      const dy = e.clientY - this.lastMouse.y;
      this.lastMouse = { x: e.clientX, y: e.clientY };
      this.onRacketDrag?.(-dy * 0.42, dx * 0.42);
      return;
    }

    if (this.visualOptions.mouseMode === 'racket') {
      this.renderer.domElement.style.cursor = 'move';
      this.receiverRimMat.color.set('#facc15');
      return;
    }

    const over = this.hitTestReceiverRacket(e.clientX, e.clientY);
    if (over !== this.hoveringRacket) {
      this.hoveringRacket = over;
      this.renderer.domElement.style.cursor = 'grab';
      this.receiverRimMat.color.set('#67e8f9');
    }
  };

  private onPointerUp = (): void => {
    if (this.draggingRacket) {
      this.draggingRacket = false;
      this.controls.enabled = this.visualOptions.mouseMode === 'camera';
      this.renderer.domElement.style.cursor =
        this.visualOptions.mouseMode === 'racket' ? 'move' : 'grab';
      this.receiverRimMat.color.set(
        this.visualOptions.mouseMode === 'racket' ? '#facc15' : '#67e8f9'
      );
    }
  };

  private updateBadgeSprite(sprite: THREE.Sprite, text: string, accentHex: string): void {
    const fresh = this.createBadgeSprite(text, accentHex);
    const oldMat = sprite.material as THREE.SpriteMaterial;
    oldMat.map?.dispose();
    oldMat.dispose();
    sprite.material = fresh.material;
  }

  private createBadgeSprite(text: string, accentHex: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 84;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 512, 84);
      ctx.font = '600 28px Inter, system-ui, sans-serif';
      const tw = ctx.measureText(text).width;
      const boxW = Math.min(500, tw + 66);
      const boxH = 56;
      const bx = (512 - boxW) / 2;
      const by = (84 - boxH) / 2;

      ctx.fillStyle = 'rgba(11, 18, 32, 0.88)';
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 28);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = accentHex;
      ctx.beginPath();
      ctx.arc(bx + 26, 42, 8.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f8fafc';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + 44, 43);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(0.76, 0.125, 1);
    sprite.renderOrder = 20;
    return sprite;
  }

  private createServerArmRig(): ServerArmRig {
    const group = new THREE.Group();

    const skinMat = new THREE.MeshStandardMaterial({ color: '#e5b290', roughness: 0.48, metalness: 0.04 });
    const sleeveMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.45, metalness: 0.06 });

    // Rounded palm gripping the handle
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.044, 20, 16), skinMat);
    palm.scale.set(1.0, 0.82, 0.78);
    palm.castShadow = true;
    group.add(palm);

    // Thumb resting on blade shoulder
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.045, 8, 12), skinMat);
    thumb.castShadow = true;
    group.add(thumb);

    // Wrapped fingers cushion
    const fingers = new THREE.Mesh(new THREE.CapsuleGeometry(0.019, 0.042, 8, 12), skinMat);
    fingers.castShadow = true;
    group.add(fingers);

    // Smooth wrist joint
    const wrist = new THREE.Mesh(new THREE.SphereGeometry(0.034, 16, 12), skinMat);
    wrist.castShadow = true;
    group.add(wrist);

    // Lower forearm (skin) + upper forearm (athletic sleeve) — exact unit-length cylinders so ZERO gap!
    const forearmSkin = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 1, 18), skinMat);
    forearmSkin.castShadow = true;
    group.add(forearmSkin);

    const forearmSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.044, 1, 18), sleeveMat);
    forearmSleeve.castShadow = true;
    group.add(forearmSleeve);

    // Crisp white continuous 3D swing arc curve (just like spin-bench!)
    const arcGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    const arcMat = new THREE.LineBasicMaterial({
      color: '#f8fafc',
      transparent: true,
      opacity: 0.75,
    });
    const swingArcLine = new THREE.Line(arcGeo, arcMat);
    group.add(swingArcLine);

    // Yellow arrow showing exact rubber-on-ball brush direction at contact
    const brushArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0, 0, 0),
      0.22,
      0xfacc15,
      0.048,
      0.028
    );
    group.add(brushArrow);

    const badgeOpponent = this.createBadgeSprite('СОПЕРНИК · подаёт', '#ef4444');
    const badgeSelf = this.createBadgeSprite('ВЫ · делаете спин', '#38bdf8');
    badgeSelf.visible = false;
    group.add(badgeOpponent, badgeSelf);

    return {
      group,
      palm,
      thumb,
      fingers,
      wrist,
      forearmSkin,
      forearmSleeve,
      sleeveMat,
      swingArcLine,
      brushArrow,
      badgeOpponent,
      badgeSelf,
    };
  }

  private orientLimb(mesh: THREE.Mesh, a: Vec3, b: Vec3): void {
    const va = new THREE.Vector3(a.x, a.y, a.z);
    const vb = new THREE.Vector3(b.x, b.y, b.z);
    const diff = new THREE.Vector3().subVectors(vb, va);
    const len = Math.max(0.04, diff.length());
    mesh.position.copy(va).addScaledVector(diff, 0.5);
    mesh.scale.set(1, len, 1);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.normalize());
  }

  private applyServerArmPose(pose: ServerArmPose, isSelfServe: boolean): void {
    const rig = this.serverArmRig;
    if (!isSelfServe && this.currentServe && this.serverCharacter.ready) {
      pose = this.serverCharacter.update(this.currentServe, pose, this.lastSampleTime);
    }

    // Orient red racket so its local +Z points along racketNormal and handle aligns with handleDir
    const normalVec = new THREE.Vector3(pose.racketNormal.x, pose.racketNormal.y, pose.racketNormal.z).normalize();
    const handleVec = new THREE.Vector3(pose.handleDir.x, pose.handleDir.y, pose.handleDir.z).normalize();
    const xAxis = handleVec.clone().negate();
    const yAxis = new THREE.Vector3().crossVectors(normalVec, xAxis).normalize();
    const orthoX = new THREE.Vector3().crossVectors(yAxis, normalVec).normalize();
    const rotMat = new THREE.Matrix4().makeBasis(orthoX, yAxis, normalVec);

    this.serverRacketGroup.position.set(pose.racketCenter.x, pose.racketCenter.y, pose.racketCenter.z);
    this.serverRacketGroup.quaternion.setFromRotationMatrix(rotMat);

    // Palm, thumb, fingers rigidly locked to the handle (kept strictly clear of the red hitting zone!)
    rig.palm.position.set(pose.handPos.x, pose.handPos.y, pose.handPos.z);
    rig.palm.quaternion.copy(this.serverRacketGroup.quaternion);

    const thumbPos = new THREE.Vector3(pose.handPos.x, pose.handPos.y, pose.handPos.z)
      .addScaledVector(handleVec, -0.022)
      .addScaledVector(normalVec, 0.010)
      .addScaledVector(yAxis, 0.022);
    rig.thumb.position.copy(thumbPos);
    rig.thumb.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), handleVec.clone().negate());

    const fingersPos = new THREE.Vector3(pose.handPos.x, pose.handPos.y, pose.handPos.z)
      .addScaledVector(normalVec, -0.022)
      .addScaledVector(yAxis, -0.014);
    rig.fingers.position.copy(fingersPos);
    rig.fingers.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), yAxis);

    rig.wrist.position.set(pose.wristPos.x, pose.wristPos.y, pose.wristPos.z);

    // Split forearm into skin lower half + athletic sleeve upper half
    const midArm: Vec3 = {
      x: pose.wristPos.x + (pose.forearmEnd.x - pose.wristPos.x) * 0.42,
      y: pose.wristPos.y + (pose.forearmEnd.y - pose.wristPos.y) * 0.42,
      z: pose.wristPos.z + (pose.forearmEnd.z - pose.wristPos.z) * 0.42,
    };
    this.orientLimb(rig.forearmSkin, pose.wristPos, midArm);
    this.orientLimb(rig.forearmSleeve, midArm, pose.forearmEnd);
    rig.sleeveMat.color.set(isSelfServe ? '#2563eb' : '#dc2626');

    // Use full-body rigged 3D mannequin for opponent serves once loaded; keep clean forearm for Make-Spin close-up
    const useCharacter = !isSelfServe && this.serverCharacter.ready && this.currentServe !== null;
    rig.palm.visible = !useCharacter;
    rig.thumb.visible = !useCharacter;
    rig.fingers.visible = !useCharacter;
    rig.wrist.visible = !useCharacter;
    rig.forearmSkin.visible = !useCharacter;
    rig.forearmSleeve.visible = !useCharacter;

    if (useCharacter && this.currentServe) {
      this.serverCharacter.setVisible(this.visualOptions.showServerRacket);
    } else {
      this.serverCharacter.setVisible(false);
    }

    // White continuous swing arc
    if (pose.fullSwingArc !== this.lastSwingArc) {
      this.lastSwingArc = pose.fullSwingArc;
      const arcPts = pose.fullSwingArc.map((p) => new THREE.Vector3(p.x, p.y, p.z));
      rig.swingArcLine.geometry.dispose();
      rig.swingArcLine.geometry = new THREE.BufferGeometry().setFromPoints(arcPts);
    }

    // Yellow brush direction arrow at contact point
    rig.brushArrow.position.set(pose.contactPoint.x, pose.contactPoint.y, pose.contactPoint.z);
    rig.brushArrow.setDirection(new THREE.Vector3(pose.brushDir.x, pose.brushDir.y, pose.brushDir.z));
    rig.brushArrow.visible = this.visualOptions.showSpinVectors;

    // Floating badge (hide in self-serve close-up so it never clutters the top of the frame)
    rig.badgeOpponent.visible = !isSelfServe;
    rig.badgeSelf.visible = false;
    if (!isSelfServe) {
      rig.badgeOpponent.position.set(
        pose.contactPoint.x + (useCharacter ? 0.14 : 0),
        useCharacter ? 1.06 : pose.contactPoint.y + 0.34,
        useCharacter ? -1.84 : pose.contactPoint.z - 0.12
      );
    }
  }

  private updateServerArmRig(serve: ServePreset, t: number): void {
    this.applyServerArmPose(computeServerArmPose(serve, t), false);
  }

  private setupLights(): void {
    const hemi = new THREE.HemisphereLight('#c7d9ff', '#111827', 0.9);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#ffffff', 1.65);
    keyLight.position.set(1.8, 3.8, 2.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 12;
    keyLight.shadow.camera.left = -2.4;
    keyLight.shadow.camera.right = 2.4;
    keyLight.shadow.camera.top = 2.4;
    keyLight.shadow.camera.bottom = -2.4;
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#60a5fa', 0.7);
    rimLight.position.set(-2.5, 2.2, -2.8);
    this.scene.add(rimLight);
  }

  private buildFloor(): void {
    const floorGeo = new THREE.PlaneGeometry(16, 16);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#0b1120',
      roughness: 0.92,
      metalness: 0.05,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.76;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const grid = new THREE.GridHelper(10, 20, '#1e293b', '#131c31');
    grid.position.y = -0.758;
    this.scene.add(grid);
  }

  private buildTable(): void {
    const tableGroup = new THREE.Group();

    const topGeo = new THREE.BoxGeometry(TABLE_WIDTH, 0.036, TABLE_LENGTH);
    const topMat = new THREE.MeshStandardMaterial({
      color: '#1554b3',
      roughness: 0.42,
      metalness: 0.08,
    });
    const top = new THREE.Mesh(topGeo, topMat);
    top.position.y = -0.018;
    top.receiveShadow = true;
    top.castShadow = true;
    tableGroup.add(top);

    const lineMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
    const lineH = 0.0012;
    const edgeW = 0.02;

    const sideLineGeo = new THREE.BoxGeometry(edgeW, lineH, TABLE_LENGTH);
    const leftLine = new THREE.Mesh(sideLineGeo, lineMat);
    leftLine.position.set(-TABLE_HALF_WIDTH + edgeW / 2, lineH / 2, 0);
    const rightLine = new THREE.Mesh(sideLineGeo, lineMat);
    rightLine.position.set(TABLE_HALF_WIDTH - edgeW / 2, lineH / 2, 0);

    const endLineGeo = new THREE.BoxGeometry(TABLE_WIDTH, lineH, edgeW);
    const farLine = new THREE.Mesh(endLineGeo, lineMat);
    farLine.position.set(0, lineH / 2, -TABLE_HALF_LENGTH + edgeW / 2);
    const nearLine = new THREE.Mesh(endLineGeo, lineMat);
    nearLine.position.set(0, lineH / 2, TABLE_HALF_LENGTH - edgeW / 2);

    const centerLineGeo = new THREE.BoxGeometry(0.005, lineH, TABLE_LENGTH);
    const centerLine = new THREE.Mesh(centerLineGeo, lineMat);
    centerLine.position.set(0, lineH / 2, 0);

    tableGroup.add(leftLine, rightLine, farLine, nearLine, centerLine);

    const apronGeo = new THREE.BoxGeometry(TABLE_WIDTH - 0.06, 0.055, TABLE_LENGTH - 0.06);
    const apronMat = new THREE.MeshStandardMaterial({
      color: '#111827',
      roughness: 0.6,
      metalness: 0.4,
    });
    const apron = new THREE.Mesh(apronGeo, apronMat);
    apron.position.y = -0.062;
    tableGroup.add(apron);

    const legGeo = new THREE.BoxGeometry(0.045, 0.72, 0.045);
    const legMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.5,
      metalness: 0.55,
    });
    const legOffsets: [number, number][] = [
      [-TABLE_HALF_WIDTH + 0.14, -TABLE_HALF_LENGTH + 0.24],
      [TABLE_HALF_WIDTH - 0.14, -TABLE_HALF_LENGTH + 0.24],
      [-TABLE_HALF_WIDTH + 0.14, TABLE_HALF_LENGTH - 0.24],
      [TABLE_HALF_WIDTH - 0.14, TABLE_HALF_LENGTH - 0.24],
    ];
    for (const [lx, lz] of legOffsets) {
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(lx, -0.4, lz);
      leg.castShadow = true;
      tableGroup.add(leg);
    }

    this.scene.add(tableGroup);
  }

  private buildNet(): void {
    const netWidth = TABLE_WIDTH + NET_OVERHANG * 2;
    const netGroup = new THREE.Group();

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 256, 64);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.lineWidth = 1.5;
      for (let x = 0; x <= 256; x += 8) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 64);
        ctx.stroke();
      }
      for (let y = 0; y <= 64; y += 8) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(256, y);
        ctx.stroke();
      }
    }
    const netTex = new THREE.CanvasTexture(canvas);
    netTex.wrapS = THREE.RepeatWrapping;
    netTex.wrapT = THREE.RepeatWrapping;
    netTex.repeat.set(8, 2);

    const netMeshGeo = new THREE.PlaneGeometry(netWidth, NET_HEIGHT - 0.012);
    const netMeshMat = new THREE.MeshBasicMaterial({
      map: netTex,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const netMesh = new THREE.Mesh(netMeshGeo, netMeshMat);
    netMesh.position.set(0, (NET_HEIGHT - 0.012) / 2, 0);
    netGroup.add(netMesh);

    const tapeGeo = new THREE.BoxGeometry(netWidth, 0.014, 0.005);
    const tapeMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.5 });
    const tape = new THREE.Mesh(tapeGeo, tapeMat);
    tape.position.set(0, NET_HEIGHT - 0.007, 0);
    netGroup.add(tape);

    const postGeo = new THREE.CylinderGeometry(0.01, 0.01, NET_HEIGHT + 0.02, 12);
    const postMat = new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.6, roughness: 0.35 });
    const leftPost = new THREE.Mesh(postGeo, postMat);
    leftPost.position.set(-netWidth / 2, NET_HEIGHT / 2, 0);
    const rightPost = new THREE.Mesh(postGeo, postMat);
    rightPost.position.set(netWidth / 2, NET_HEIGHT / 2, 0);
    netGroup.add(leftPost, rightPost);

    this.scene.add(netGroup);
  }

  private createSpinBallMesh(): THREE.Mesh {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, 512, 256);

      ctx.fillStyle = '#16a34a';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillRect(256, 128, 128, 128);

      ctx.fillStyle = '#ea580c';
      ctx.fillRect(128, 128, 128, 128);
      ctx.fillRect(384, 0, 128, 128);

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 123, 512, 10);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.SphereGeometry(BALL_RADIUS * 1.45, 32, 24);
    const mat = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.32,
      metalness: 0.05,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    return mesh;
  }

  private createSpinVisuals(): { axisMesh: THREE.Mesh; ringGroup: THREE.Group } {
    const axisGeo = new THREE.CylinderGeometry(0.0032, 0.0032, 0.14, 10);
    const axisMat = new THREE.MeshBasicMaterial({ color: '#22d3ee' });
    const axisMesh = new THREE.Mesh(axisGeo, axisMat);

    const ringGroup = new THREE.Group();
    const torusGeo = new THREE.TorusGeometry(0.052, 0.0034, 10, 40, Math.PI * 1.55);
    const torusMat = new THREE.MeshBasicMaterial({ color: '#2dd4bf' });
    const torus = new THREE.Mesh(torusGeo, torusMat);
    torus.rotation.x = -Math.PI / 2;
    ringGroup.add(torus);

    const coneGeo = new THREE.ConeGeometry(0.011, 0.026, 10);
    const coneMat = new THREE.MeshBasicMaterial({ color: '#5eead4' });
    const cone = new THREE.Mesh(coneGeo, coneMat);
    const endAngle = Math.PI * 1.55;
    const r = 0.052;
    cone.position.set(Math.cos(endAngle) * r, 0, -Math.sin(endAngle) * r);
    const tangent = new THREE.Vector3(-Math.sin(endAngle), 0, -Math.cos(endAngle)).normalize();
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
    ringGroup.add(cone);

    return { axisMesh, ringGroup };
  }

  private createRacketMesh(style: 'solid' | 'holo'): THREE.Group {
    const group = new THREE.Group();

    const bladeGeo = new THREE.CylinderGeometry(0.078, 0.078, 0.011, 32);
    bladeGeo.scale(0.95, 1.0, 1.06);
    bladeGeo.rotateX(Math.PI / 2);

    if (style === 'solid') {
      const redMat = new THREE.MeshStandardMaterial({
        color: '#dc2626',
        roughness: 0.35,
        metalness: 0.05,
      });
      // The cylinder's top cap becomes +Z after rotateX. Only that rubber
      // faces the ball at impact. Keep the plywood edge visible edge-on.
      const blackMat = new THREE.MeshStandardMaterial({ color: '#22242b', roughness: .48 });
      const edgeMat = new THREE.MeshStandardMaterial({ color: '#e9bd89', roughness: .7 });
      const blade = new THREE.Mesh(bladeGeo, [edgeMat, redMat, blackMat]);
      blade.castShadow = true;
      group.add(blade);

      // Handle aligned strictly along -X so the sculpted palm wraps it seamlessly
      const handleGeo = new THREE.BoxGeometry(0.105, 0.024, 0.016);
      const handleMat = new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.65 });
      const handle = new THREE.Mesh(handleGeo, handleMat);
      handle.position.set(-0.115, 0, 0);
      group.add(handle);
    } else {
      const holoMat = new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#0284c7',
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: 0.36,
        roughness: 0.25,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const blade = new THREE.Mesh(bladeGeo, holoMat);
      this.receiverBladeMesh = blade;
      group.add(blade);

      const rimGeo = new THREE.TorusGeometry(0.078, 0.0046, 12, 40);
      rimGeo.scale(0.95, 1.06, 1.0);
      this.receiverRimMat = new THREE.MeshBasicMaterial({ color: '#67e8f9' });
      const rim = new THREE.Mesh(rimGeo, this.receiverRimMat);
      group.add(rim);

      // Sideways handle pointing toward receiver's right (+X)
      const handleGeo = new THREE.BoxGeometry(0.095, 0.024, 0.014);
      const handleMat = new THREE.MeshStandardMaterial({
        color: '#b45309',
        transparent: true,
        opacity: 0.8,
        roughness: 0.4,
      });
      const handle = new THREE.Mesh(handleGeo, handleMat);
      handle.position.set(0.11, -0.042, 0);
      handle.rotation.z = -0.36;
      group.add(handle);

      const handleEdges = new THREE.LineSegments(
        new THREE.EdgesGeometry(handleGeo),
        new THREE.LineBasicMaterial({ color: '#67e8f9' })
      );
      handleEdges.position.copy(handle.position);
      handleEdges.rotation.copy(handle.rotation);
      group.add(handleEdges);
    }

    return group;
  }

  public setVisualOptions(opts: Partial<SceneVisualOptions>): void {
    const prevLang = this.visualOptions.lang ?? 'ru';
    this.visualOptions = { ...this.visualOptions, ...opts };
    const nextLang = this.visualOptions.lang ?? 'ru';
    if (nextLang !== prevLang) {
      if (nextLang === 'en') {
        this.updateBadgeSprite(this.receiverBadge, 'YOU · your racket', '#38bdf8');
        this.updateBadgeSprite(this.serverArmRig.badgeOpponent, 'OPPONENT · serves', '#ef4444');
        this.updateBadgeSprite(this.serverArmRig.badgeSelf, 'YOU · making spin', '#38bdf8');
      } else {
        this.updateBadgeSprite(this.receiverBadge, 'ВЫ · ваша ракетка', '#38bdf8');
        this.updateBadgeSprite(this.serverArmRig.badgeOpponent, 'СОПЕРНИК · подаёт', '#ef4444');
        this.updateBadgeSprite(this.serverArmRig.badgeSelf, 'ВЫ · делаете спин', '#38bdf8');
      }
    }
    this.fanGroup.visible = this.visualOptions.showFan;
    this.spinGroup.visible = this.visualOptions.showSpinVectors;
    this.racketNormalArrow.visible = this.visualOptions.showSpinVectors;
    this.spinDeflectionArrow.visible = this.visualOptions.showSpinVectors;
    this.serverRacketGroup.visible = this.visualOptions.showServerRacket;
    this.serverArmRig.group.visible = this.visualOptions.showServerRacket;
    this.serverCharacter.setVisible(this.visualOptions.showServerRacket && this.currentMakeSpin === null);
    this.serverArmRig.brushArrow.visible = this.visualOptions.showSpinVectors;
    this.receiverRacketGroup.visible = this.visualOptions.showRacketOutline;
    this.receiverSwingLine.visible = this.visualOptions.showRacketOutline;
    this.receiverBadge.visible = this.visualOptions.showRacketOutline;
    this.controls.enabled = this.visualOptions.mouseMode === 'camera';
    this.renderer.domElement.style.cursor =
      this.visualOptions.mouseMode === 'racket' ? 'move' : 'grab';
    if (this.receiverRimMat) {
      this.receiverRimMat.color.set(
        this.visualOptions.mouseMode === 'racket' ? '#facc15' : '#67e8f9'
      );
    }
  }

  public updateSimulation(
    serve: ServePreset,
    config: ReceiverConfig,
    sim: SimulationResult,
    fan: FanTrajectory[]
  ): void {
    this.currentMakeSpin = null;
    this.currentServe = serve;
    this.currentConfig = { ...config };
    this.currentSim = sim;

    this.clearGroup(this.trajectoriesGroup);
    this.buildTrajectories(sim);

    this.clearGroup(this.fanGroup);
    this.buildTrajectoryFan(fan);
    this.fanGroup.visible = this.visualOptions.showFan;

    this.clearGroup(this.markersGroup);
    this.buildMarkers(sim);

    this.serverRacketGroup.visible = this.visualOptions.showServerRacket;
    this.serverArmRig.group.visible = this.visualOptions.showServerRacket;
    this.serverCharacter.setVisible(this.visualOptions.showServerRacket && this.currentMakeSpin === null);

    if (sim.contact) {
      const cPos = sim.contact.pos;
      const nVec = getRacketNormal(config.pitchDeg, config.yawDeg);
      const normalThree = new THREE.Vector3(nVec.x, nVec.y, nVec.z).normalize();

      const rx = cPos.x - normalThree.x * (BALL_RADIUS * 1.4);
      const ry = Math.max(0.11, cPos.y - normalThree.y * (BALL_RADIUS * 1.4));
      const rz = cPos.z - normalThree.z * (BALL_RADIUS * 1.4);

      this.receiverRacketGroup.position.set(rx, ry, rz);
      this.receiverBadge.position.set(rx, ry - 0.16, rz + 0.06);

      // Build visible cyan swing arc for the receiver's stroke (forwardSpeed + verticalBrush)
      const yawRad = (config.yawDeg * Math.PI) / 180;
      const vx = Math.sin(yawRad) * config.forwardSpeed;
      const vy = config.verticalBrush;
      const vz = -Math.cos(yawRad) * config.forwardSpeed;
      const strokeSpeed = Math.hypot(vx, vy, vz);
      if (strokeSpeed > 0.15) {
        const halfLen = Math.min(0.28, 0.06 + strokeSpeed * 0.065);
        const dx = (vx / strokeSpeed) * halfLen;
        const dy = (vy / strokeSpeed) * halfLen;
        const dz = (vz / strokeSpeed) * halfLen;
        const arcPts: THREE.Vector3[] = [];
        for (let i = 0; i <= 20; i++) {
          const s = (i / 20) * 2 - 1; // -1..+1
          arcPts.push(
            new THREE.Vector3(rx + dx * s, Math.max(0.05, ry + dy * s), rz + dz * s)
          );
        }
        this.receiverSwingLine.geometry.dispose();
        this.receiverSwingLine.geometry = new THREE.BufferGeometry().setFromPoints(arcPts);
        this.receiverSwingLine.visible = this.visualOptions.showRacketOutline;
      } else {
        this.receiverSwingLine.visible = false;
      }

      const up = new THREE.Vector3(0, 1, 0);
      const right = new THREE.Vector3().crossVectors(up, normalThree).normalize();
      const correctedUp = new THREE.Vector3().crossVectors(normalThree, right).normalize();
      const rotMat = new THREE.Matrix4().makeBasis(right, correctedUp, normalThree);
      this.receiverRacketGroup.quaternion.setFromRotationMatrix(rotMat);
      this.receiverRacketGroup.visible = this.visualOptions.showRacketOutline;
      this.receiverBadge.visible = this.visualOptions.showRacketOutline;

      this.racketNormalArrow.position.set(cPos.x, cPos.y, cPos.z);
      this.racketNormalArrow.setDirection(normalThree);
      this.racketNormalArrow.setLength(0.26, 0.055, 0.03);
      this.racketNormalArrow.visible = this.visualOptions.showSpinVectors;

      const defl = sim.contact.spinDeflection;
      const deflLen = Math.hypot(defl.x, defl.y, defl.z);
      if (deflLen > 0.12 && this.visualOptions.showSpinVectors && !this.visualOptions.hideReturnPreview) {
        const deflDir = new THREE.Vector3(defl.x, defl.y, defl.z).normalize();
        this.spinDeflectionArrow.position.set(cPos.x, cPos.y, cPos.z);
        this.spinDeflectionArrow.setDirection(deflDir);
        this.spinDeflectionArrow.setLength(Math.min(0.36, 0.09 + deflLen * 0.14), 0.05, 0.028);
        this.spinDeflectionArrow.visible = true;
      } else {
        this.spinDeflectionArrow.visible = false;
      }
    }
  }

  public updateMakeSpin(
    startPos: Vec3,
    config: MakeSpinConfig,
    sim: SimulationResult,
    presetId?: string
  ): void {
    this.currentServe = null;
    this.currentConfig = null;
    this.currentMakeSpin = { startPos: { ...startPos }, config: { ...config }, presetId };
    this.currentSim = sim;

    this.clearGroup(this.trajectoriesGroup);
    this.buildTrajectories(sim);
    this.clearGroup(this.fanGroup);
    this.clearGroup(this.markersGroup);
    this.buildMarkers(sim);

    // Hide receiver paddle/arrows (no opponent, only YOUR serving arm!)
    this.receiverRacketGroup.visible = false;
    this.receiverSwingLine.visible = false;
    this.receiverBadge.visible = false;
    this.racketNormalArrow.visible = false;
    this.spinDeflectionArrow.visible = false;

    this.serverRacketGroup.visible = true;
    this.serverArmRig.group.visible = true;
    this.serverCharacter.setVisible(false);
  }

  public setTime(t: number): void {
    if (!this.currentSim) return;
    this.lastSampleTime = t;
    const sample = sampleAtTime(this.currentSim, t);

    // Animate serving arm (either YOUR arm in Make-the-Spin mode, or opponent's arm in Receive mode)
    if (this.currentMakeSpin) {
      this.applyServerArmPose(
        computeMakeSpinArmPose(
          this.currentMakeSpin.startPos,
          this.currentMakeSpin.config,
          t,
          this.currentMakeSpin.presetId
        ),
        true
      );
    } else if (this.currentServe) {
      this.updateServerArmRig(this.currentServe, t);
    }

    // Animate receiver's blue racket smoothly along its stroke (forwardSpeed + verticalBrush) around contactTime
    if (this.currentSim.contact && this.currentConfig && this.currentSim.events.contactTime !== null) {
      const cPos = this.currentSim.contact.pos;
      const nVec = getRacketNormal(this.currentConfig.pitchDeg, this.currentConfig.yawDeg);
      const baseRx = cPos.x - nVec.x * (BALL_RADIUS * 1.4);
      const baseRy = Math.max(0.11, cPos.y - nVec.y * (BALL_RADIUS * 1.4));
      const baseRz = cPos.z - nVec.z * (BALL_RADIUS * 1.4);

      const yawRad = (this.currentConfig.yawDeg * Math.PI) / 180;
      const vx = Math.sin(yawRad) * this.currentConfig.forwardSpeed;
      const vy = this.currentConfig.verticalBrush;
      const vz = -Math.cos(yawRad) * this.currentConfig.forwardSpeed;
      const strokeSpeed = Math.hypot(vx, vy, vz);

      if (strokeSpeed > 0.15) {
        const hitT = this.currentSim.events.contactTime;
        const halfDur = 0.24;
        const raw = Math.max(-1, Math.min(1, (t - hitT) / halfDur));
        // Smooth ease passing through 0 exactly at t === hitT
        const s = Math.sin(raw * (Math.PI / 2));
        const halfLen = Math.min(0.28, 0.06 + strokeSpeed * 0.065);
        const rx = baseRx + (vx / strokeSpeed) * halfLen * s;
        const ry = Math.max(0.08, baseRy + (vy / strokeSpeed) * halfLen * s);
        const rz = baseRz + (vz / strokeSpeed) * halfLen * s;
        this.receiverRacketGroup.position.set(rx, ry, rz);
      } else {
        this.receiverRacketGroup.position.set(baseRx, baseRy, baseRz);
      }
    }

    this.ballGroup.position.set(sample.pos.x, sample.pos.y, sample.pos.z);
    this.ballMesh.scale.setScalar(this.currentMakeSpin ? 1 : 1 / 1.45);

    // Non-penetration guard: keep rigid plastic ball flush on the front face of the red rubber (zero gap, zero clipping)
    if (this.currentMakeSpin && this.serverRacketGroup.visible && Math.abs(t - this.currentSim.events.serveHitTime) < 0.08) {
      const rPos = this.serverRacketGroup.position;
      const rNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(this.serverRacketGroup.quaternion).normalize();
      const rel = new THREE.Vector3().subVectors(this.ballGroup.position, rPos);
      const distAlongNormal = rel.dot(rNormal);
      const lateralDist = rel.clone().addScaledVector(rNormal, -distAlongNormal).length();
      const minFrontDist = BALL_RADIUS * 1.45 + 0.0055;
      if (lateralDist < 0.095 && distAlongNormal < minFrontDist && distAlongNormal > -0.05) {
        this.ballGroup.position.addScaledVector(rNormal, minFrontDist - distAlongNormal);
      }
    }

    // Deterministic smooth ball rotation from exact integrated ∫|ω|dt (never jumps or explodes at contact!)
    const spinVec = new THREE.Vector3(sample.spin.x, sample.spin.y, sample.spin.z);
    const spinMag = spinVec.length();
    if (spinMag > 1.0) {
      const axis = spinVec.clone().normalize();
      this.currentBallQuat.setFromAxisAngle(axis, sample.spinAngle * 0.35);
    } else if (sample.spinAngle < 0.01) {
      this.currentBallQuat.identity();
    }
    this.ballMesh.quaternion.copy(this.currentBallQuat);

    if (spinMag > 8 && this.visualOptions.showSpinVectors) {
      this.spinGroup.visible = true;
      const spinAxis = spinVec.clone().normalize();
      this.spinGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), spinAxis);
      const scaleFactor = Math.min(1.35, 0.72 + (spinMag / 260) * 0.55);
      this.spinGroup.scale.setScalar(scaleFactor);
    } else {
      this.spinGroup.visible = false;
    }
  }

  private buildTrajectories(sim: SimulationResult): void {
    const servePts: THREE.Vector3[] = [];
    const returnPts: THREE.Vector3[] = [];

    for (const s of sim.samples) {
      if (s.phase === 'serve_toss' || s.phase === 'serve_dwell') continue;
      const v = new THREE.Vector3(s.pos.x, s.pos.y, s.pos.z);
      if (
        s.phase === 'serve_flight_1' ||
        s.phase === 'serve_flight_2' ||
        s.phase === 'serve_after_bounce'
      ) {
        servePts.push(v);
      } else {
        if (returnPts.length === 0 && servePts.length > 0) {
          returnPts.push(servePts[servePts.length - 1].clone());
        }
        returnPts.push(v);
      }
    }

    if (servePts.length >= 2) {
      const curve = new THREE.CatmullRomCurve3(servePts);
      const tubeGeo = new THREE.TubeGeometry(curve, Math.min(140, servePts.length * 2), 0.0052, 8, false);
      const tubeMat = new THREE.MeshBasicMaterial({ color: '#34d399' });
      this.trajectoriesGroup.add(new THREE.Mesh(tubeGeo, tubeMat));
    }

    if (returnPts.length >= 2 && !this.visualOptions.hideReturnPreview) {
      const curve = new THREE.CatmullRomCurve3(returnPts);
      const returnColor = sim.outcome === 'in' ? '#f59e0b' : '#ef4444';
      const tubeGeo = new THREE.TubeGeometry(curve, Math.min(140, returnPts.length * 2), 0.0068, 8, false);
      const tubeMat = new THREE.MeshBasicMaterial({ color: returnColor });
      this.trajectoriesGroup.add(new THREE.Mesh(tubeGeo, tubeMat));
    }

    // Optional ghost no-spin reference trajectory (dashed gray line to visualize Magnus bend!)
    if (this.visualOptions.showNoSpinGhost && sim.noSpinPoints && sim.noSpinPoints.length >= 2) {
      const gPts = sim.noSpinPoints.map((p) => new THREE.Vector3(p.x, p.y, p.z));
      const gGeo = new THREE.BufferGeometry().setFromPoints(gPts);
      const gMat = new THREE.LineDashedMaterial({
        color: '#94a3b8',
        dashSize: 0.055,
        gapSize: 0.035,
        transparent: true,
        opacity: 0.65,
      });
      const gLine = new THREE.Line(gGeo, gMat);
      gLine.computeLineDistances();
      this.trajectoriesGroup.add(gLine);
    }
  }

  private buildTrajectoryFan(fan: FanTrajectory[]): void {
    if (fan.length < 2) return;

    const sampleCount = 34;
    const resampled: THREE.Vector3[][] = [];
    const colors: THREE.Color[] = [];

    for (const traj of fan) {
      const pts = traj.points.map((p) => new THREE.Vector3(p.x, p.y, p.z));
      const curve = new THREE.CatmullRomCurve3(pts);
      resampled.push(curve.getPoints(sampleCount - 1));

      if (traj.outcome === 'in') {
        colors.push(new THREE.Color('#38bdf8'));
      } else if (traj.outcome === 'net' || traj.outcome === 'short') {
        colors.push(new THREE.Color('#7c3aed'));
      } else {
        colors.push(new THREE.Color('#a855f7'));
      }
    }

    const positions: number[] = [];
    const vertColors: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i < resampled.length; i++) {
      const row = resampled[i];
      const col = colors[i];
      for (let j = 0; j < sampleCount; j++) {
        const p = row[j];
        positions.push(p.x, p.y, p.z);
        vertColors.push(col.r, col.g, col.b);
      }
    }

    for (let i = 0; i < resampled.length - 1; i++) {
      for (let j = 0; j < sampleCount - 1; j++) {
        const a = i * sampleCount + j;
        const b = (i + 1) * sampleCount + j;
        const c = (i + 1) * sampleCount + (j + 1);
        const d = i * sampleCount + (j + 1);
        indices.push(a, b, d, b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(vertColors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.fanGroup.add(new THREE.Mesh(geo, mat));

    const edgeIndices = [0, resampled.length - 1];
    for (const idx of edgeIndices) {
      const lineGeo = new THREE.BufferGeometry().setFromPoints(resampled[idx]);
      const lineMat = new THREE.LineBasicMaterial({
        color: colors[idx],
        transparent: true,
        opacity: 0.72,
      });
      this.fanGroup.add(new THREE.Line(lineGeo, lineMat));
    }
  }

  private buildMarkers(sim: SimulationResult): void {
    const addRing = (pos: Vec3, color: string, radius = 0.048) => {
      const geo = new THREE.RingGeometry(radius * 0.55, radius, 28);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(pos.x, 0.004, pos.z);
      this.markersGroup.add(mesh);
    };

    if (sim.events.serverBounceTime !== null) {
      const s = sampleAtTime(sim, sim.events.serverBounceTime);
      addRing(s.pos, '#34d399', 0.042);
    }
    if (sim.events.receiverBounceTime !== null) {
      const s = sampleAtTime(sim, sim.events.receiverBounceTime);
      addRing(s.pos, '#34d399', 0.048);
    }
    if (!this.visualOptions.hideReturnPreview && sim.landingPos && sim.outcome === 'in') {
      addRing(sim.landingPos, '#f59e0b', 0.068);
    } else if (!this.visualOptions.hideReturnPreview && sim.landingPos && sim.outcome !== 'net') {
      addRing(
        { x: sim.landingPos.x, y: 0.004, z: sim.landingPos.z },
        '#ef4444',
        0.055
      );
    }
  }

  public setCameraFocus(target: Vec3, offset: Vec3): void {
    this.camera.position.set(
      target.x + offset.x,
      target.y + offset.y,
      target.z + offset.z
    );
    this.controls.target.set(target.x, target.y, target.z);
    this.controls.update();
  }

  public setCameraPreset(preset: CameraPreset): void {
    switch (preset) {
      case 'receiver':
        this.camera.position.set(1.25, 1.15, 2.75);
        this.controls.target.set(0, 0.16, -0.08);
        break;
      case 'opponent': {
        const s = this.currentServe?.startPos ?? { x: -0.2, y: 0.34, z: -1.34 };
        this.camera.position.set(s.x + 0.72, s.y + 0.42, s.z + 1.25);
        this.controls.target.set(s.x + 0.08, s.y + 0.06, s.z - 0.28);
        break;
      }
      case 'side':
        this.camera.position.set(2.65, 0.88, 0.15);
        this.controls.target.set(0, 0.16, -0.05);
        break;
      case 'top':
        this.camera.position.set(0, 3.55, 0.45);
        this.controls.target.set(0, 0, -0.1);
        break;
      case 'contact': {
        const c = this.currentMakeSpin?.startPos ?? this.currentSim?.contact?.pos ?? { x: 0, y: 0.22, z: 1.32 };
        this.camera.position.set(c.x + 0.65, c.y + 0.36, c.z + 0.74);
        this.controls.target.set(c.x, c.y, c.z);
        break;
      }
    }
    this.controls.update();
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      if ((child as THREE.Mesh).geometry) {
        (child as THREE.Mesh).geometry.dispose();
      }
      const mat = (child as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    }
  }

  private handleResize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown, true);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.controls.dispose();
    this.serverCharacter.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
