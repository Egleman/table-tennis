import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SERVE_TOSS_DURATION, tossRise } from '../physics/simulation';
import type { ServePreset } from '../physics/types';
import { motion, torso } from './serveMotion';
import { grip } from './grip';
import type { ServerArmPose } from './opponentPose';

const V = THREE.Vector3;
const up = new V(0, 1, 0);

// Solve the triangle in its bend plane, keeping both links rigid and
// retaining a little flexion at full reach. Pole is a direction, not a point.
function hinge(start: THREE.Vector3, target: THREE.Vector3, pole: THREE.Vector3, a: number, b: number) {
  const delta = target.clone().sub(start);
  const distance = THREE.MathUtils.clamp(delta.length(), Math.abs(a - b) + .045, a + b - .008);
  const axis = delta.normalize();
  const along = (a * a + distance * distance - b * b) / (2 * distance);
  const radial = Math.sqrt(Math.max(0, a * a - along * along));
  const outward = pole.clone().projectOnPlane(axis);
  if (outward.lengthSq() < 1e-8) outward.copy(Math.abs(axis.y) < .9 ? up : new V(1, 0, 0)).projectOnPlane(axis);
  return {
    joint: start.clone().addScaledVector(axis, along).addScaledVector(outward.normalize(), radial),
    end: start.clone().addScaledVector(axis, distance),
  };
}

// Use the common bind-pose coordinates of both Xbot meshes. The pattern
// follows skinning and stays continuous across the original UV seams.
function createGridMaterial() {
  const material = new THREE.MeshStandardMaterial({
    color: '#0c0f1a',
    emissive: '#6366f1',
    emissiveIntensity: .7,
    roughness: .56,
    metalness: .20,
  });
  material.onBeforeCompile = shader => {
    const varyings = `
      varying vec3 gridPosition;
      varying vec3 gridNormal;
    `;
    shader.vertexShader = varyings + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      gridPosition = position;
      gridNormal = normal;
    `);
    shader.fragmentShader = varyings + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 p = gridPosition;
      vec3 cell = p / .036;
      // Suppress planes grazing the surface so they don't fill an entire
      // shoulder or joint. Both meshes use the same physical cell size.
      vec3 weight = 1.0 - smoothstep(vec3(.48), vec3(.87), abs(normalize(gridNormal)));
      // Equiangular cube projection around the head. An odd cell count
      // puts the dominant coordinate halfway between lines on every face.
      if (p.y > 1.55 && abs(p.x) < .13) {
        vec3 h = (p - vec3(0., 1.684, .005)) / vec3(.09, .125, .12);
        float extent = max(max(abs(h.x), abs(h.y)), abs(h.z));
        cell = atan(h / max(extent, .001)) * (10.0 / PI);
        weight = vec3(1.);
      }
      vec3 dist = abs(fract(cell + 0.5) - 0.5);
      vec3 pixel = max(fwidth(cell), vec3(.0001));
      vec3 width = max(pixel, vec3(.065));
      vec3 lines = weight * (1.0 - smoothstep(width * .08, width * .92, dist)) * (.065 / width);
      float grid = max(lines.x, max(lines.y, lines.z));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.38, 0.46, 1.0), grid);
      totalEmissiveRadiance *= grid;
    `);
  };
  return material;
}

/**
 * Rigged 3D humanoid opponent server (Mixamo Xbot.glb) with unified dark grid styling
 * with a forward-animated racket arm and analytical IK for the toss and feet.
 */
export class ServerCharacter {
  public readonly group = new THREE.Group();
  private modelRoot: THREE.Object3D | null = null;
  private bones = new Map<string, THREE.Bone>();
  private restPos = new Map<string, THREE.Vector3>();
  private isLoaded = false;
  private disposed = false;

  private scale = 1;

  private disposableMaterials: THREE.Material[] = [];

  constructor(onReady?: () => void) {
    this.group.name = 'ServerCharacterRoot';
    this.loadModel(onReady);
  }

  public get ready(): boolean {
    return this.isLoaded;
  }

  private loadModel(onReady?: () => void): void {
    const loader = new GLTFLoader();
    const base = import.meta.env.BASE_URL || '/';
    const url = `${base}models/Xbot.glb`;

    loader.load(
      url,
      (gltf) => {
        if (this.disposed) return;

        const root = gltf.scene;
        this.modelRoot = root;

        const material = createGridMaterial();
        this.disposableMaterials.push(material);

        root.traverse((obj) => {
          if ((obj as THREE.Bone).isBone) {
            const bone = obj as THREE.Bone;
            const cleanName = bone.name.replace(/^mixamorig:?/, '');
            this.bones.set(cleanName, bone);
            this.restPos.set(cleanName, bone.position.clone());
            if (/Hips|Spine|Neck|Head/.test(cleanName)) {
              bone.rotation.order = 'YXZ';
            }
          }
          if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
            const mesh = obj as THREE.SkinnedMesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            mesh.frustumCulled = false;

            mesh.material = material;
          }
        });

        this.applyFingerGrip();
        this.group.add(root);
        this.scale = this.bones.get('Hips')!.getWorldScale(new V()).x;
        this.isLoaded = true;
        onReady?.();
      },
      undefined,
      (err) => {
        console.warn('[ServerCharacter] Failed to load Xbot.glb:', err);
      }
    );
  }

  private getBone(name: string): THREE.Bone | undefined {
    return this.bones.get(name);
  }

  /**
   * Sculpt authentic shakehand grip on RightHand and open flat palm on LeftHand.
   */
  private applyFingerGrip(): void {
    const curledFingers = ['Middle', 'Ring', 'Pinky'];
    for (const f of curledFingers) {
      const b1 = this.getBone(`RightHand${f}1`);
      const b2 = this.getBone(`RightHand${f}2`);
      const b3 = this.getBone(`RightHand${f}3`);
      if (b1) b1.rotation.set(0, 0, 1.05);
      if (b2) b2.rotation.set(0, 0, 1.25);
      if (b3) b3.rotation.set(0, 0, 0.85);
    }

    // Directions in the Xbot hand frame. Lay the index along the lower
    // edge of the black rubber and pinch the red side with the thumb.
    const pinch = (finger: string, directions: number[][]) => {
      const parent = new THREE.Quaternion();
      directions.forEach(([x, y, z], i) => {
        const joint = this.getBone(`RightHand${finger}${i + 1}`)!;
        const child = this.getBone(`RightHand${finger}${i + 2}`)!;
        const direction = new V(x, y, z).normalize().applyQuaternion(parent.clone().invert());
        joint.quaternion.setFromUnitVectors(child.position.clone().normalize(), direction);
        parent.multiply(joint.quaternion);
      });
    };
    pinch('Index', [[-19, -8, 31], [-6, -20, 20], [-1, -19, 14]]);
    pinch('Thumb', [[-36, -21, -6], [-31, -14, 4], [-21, -7, 11]]);

    const leftFingers = ['Index', 'Middle', 'Ring', 'Pinky'];
    for (const f of leftFingers) {
      const b1 = this.getBone(`LeftHand${f}1`);
      const b2 = this.getBone(`LeftHand${f}2`);
      if (b1) b1.rotation.set(0, 0, -0.10);
      if (b2) b2.rotation.set(0, 0, -0.12);
    }
  }

  public point(name: string): THREE.Vector3 {
    return this.bones.get(name)!.getWorldPosition(new THREE.Vector3());
  }

  private orient(name: string, rotation: THREE.Quaternion): void {
    const bone = this.bones.get(name)!;
    const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
    bone.quaternion.copy(parent.invert().multiply(rotation));
    bone.updateWorldMatrix(false, false);
  }

  private length(child: string): number {
    return this.restPos.get(child)!.length() * this.scale;
  }

  private leg(side: string, sign: number, m: ReturnType<typeof motion>): void {
    const hip = this.point(side + 'UpLeg');
    const ankle = new V(sign * m.spread, .09, 0).applyAxisAngle(up, m.footYaw)
      .add(new V(m.rootX, -.76, m.rootZ));
    const step = sign < 0 ? m.rightStep : m.leftStep;
    const planted = new V(m.rootX + m.recoverX + sign * .305, -.67, m.rootZ + sign * .035);
    ankle.lerp(planted, step);
    ankle.y += .055 * Math.sin(Math.PI * step);
    const yaw = m.footYaw * (1 - step) - sign * .24;
    const forward = new V(Math.sin(yaw), 0, Math.cos(yaw));
    const { joint } = hinge(hip, ankle, forward, this.length(side + 'Leg'), this.length(side + 'Foot'));
    const foot = new THREE.Quaternion().setFromAxisAngle(up, yaw);
    const aim = (child: string, from: THREE.Vector3, to: THREE.Vector3) => {
      const rest = this.restPos.get(child)!.clone().normalize().applyQuaternion(foot);
      return new THREE.Quaternion().setFromUnitVectors(rest, to.clone().sub(from).normalize()).multiply(foot);
    };
    this.orient(side + 'UpLeg', aim(side + 'Leg', hip, joint));
    this.orient(side + 'Leg', aim(side + 'Foot', joint, ankle));
    this.orient(side + 'Foot', foot);
  }

  private arm(side: string, sign: number, goal: THREE.Vector3, pole: THREE.Vector3,
              bend: number, twist: number) {
    const shoulder = this.point(side + 'Arm');
    const fore = this.length(side + 'Hand');
    const palm = this.length(side + 'HandMiddle1') * .74;
    // Include the bent hand in the lower link. IK targets the grip, not a
    // guessed wrist obtained by extending the racket handle in a straight line.
    const reach = Math.hypot(fore + palm * Math.cos(bend), palm * Math.sin(bend));
    const { joint, end } = hinge(shoulder, goal, pole, this.length(side + 'ForeArm'), reach);
    const upper = joint.clone().sub(shoulder).normalize();
    const lower = end.clone().sub(joint).normalize();
    const axis = upper.clone().cross(lower).normalize();
    lower.applyAxisAngle(axis, -Math.atan2(palm * Math.sin(bend), fore + palm * Math.cos(bend)));
    const hand = lower.clone().applyAxisAngle(axis, bend);
    // Mixamo Xbot's arms run along ±X in bind pose. Use the elbow plane
    // instead of world up, which flips when the arm crosses vertical.
    const align = (dir: THREE.Vector3, roll: number) => {
      const x = dir.clone().multiplyScalar(sign);
      const y = axis.clone().multiplyScalar(-sign).applyAxisAngle(dir, roll);
      const z = x.clone().cross(y).normalize();
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    };
    this.orient(side + 'Arm', align(upper, 0));
    this.orient(side + 'ForeArm', align(lower, twist));
    this.orient(side + 'Hand', align(hand, twist));
    return { joint, end, wrist: this.point(side + 'Hand'), twist };
  }

  private setTorso(m: ReturnType<typeof motion>) {
    const {root, hips, spine, clavicle} = torso(m);
    this.group.position.copy(root);
    this.group.rotation.y = m.hipYaw;
    this.bones.get('Hips')!.rotation.copy(hips);
    for (const part of ['Spine', 'Spine1', 'Spine2']) {
      this.bones.get(part)!.rotation.copy(spine);
    }
    this.bones.get('RightShoulder')!.rotation.copy(clavicle);
    this.bones.get('LeftShoulder')!.rotation.set(0, -.2 * (1-m.drive), 0);
  }

  private followBall(serve: ServePreset, t: number, m: ReturnType<typeof motion>) {
    const target = new V().copy(serve.startPos);
    target.y += tossRise(t);
    // Let the gaze lead the return to ready after the ball leaves the blade.
    target.lerp(new V(0, .13, 0), THREE.MathUtils.smoothstep(m.dt, 0, .33));
    const direction = target.sub(this.point('Neck'));
    const yaw = Math.atan2(direction.x, direction.z);
    const pitch = Math.atan2(.14 - direction.y, Math.hypot(direction.x, direction.z));
    const neckYaw = THREE.MathUtils.clamp(yaw - m.chestYaw, -1.08, 1.08);
    const look = new THREE.Quaternion().setFromEuler(new THREE.Euler(
      THREE.MathUtils.clamp(pitch * .78, -.43, .83), m.chestYaw + neckYaw, m.tilt * .25, 'YXZ'));
    const chest = this.bones.get('Spine2')!.getWorldQuaternion(new THREE.Quaternion());
    const half = new THREE.Quaternion().slerp(chest.invert().multiply(look), .5);
    this.bones.get('Neck')!.quaternion.copy(half);
    this.bones.get('Head')!.quaternion.copy(half);
  }

  public gripPoint() {
    const hand = this.bones.get('RightHand')!;
    return grip.palm.clone().applyQuaternion(hand.getWorldQuaternion(new THREE.Quaternion()))
      .add(this.point('RightHand'));
  }

  public update(serve: ServePreset, pose: ServerArmPose, t: number): ServerArmPose {
    if (!this.isLoaded) return pose;
    const m = motion(serve, t);
    const { chestYaw, ready } = m;
    this.setTorso(m);
    this.leg('Left', 1, m);
    this.leg('Right', -1, m);

    const u = THREE.MathUtils.clamp(t / SERVE_TOSS_DURATION, 0, 1);
    this.followBall(serve, t, m);

    const retract = m.smoothPendulum
      ? THREE.MathUtils.smootherstep(t, .35, .72)
      : THREE.MathUtils.smoothstep(u, .57, 1.01);
    const left = this.point('LeftArm').add(new V(.11 * (1 - ready), -.31 + .12 * ready, .115 + .2 * ready).applyAxisAngle(up, chestYaw * .4));
    const toss = new V().copy(serve.startPos);
    toss.y += -.045 + .195 * (1 - (1 - Math.min(1, u / .19)) ** 2) - .07 * THREE.MathUtils.smoothstep(u,.32,.71);
    if (m.smoothPendulum) {
      // The free hand stays under the rising toss briefly and folds back
      // before the forehand sweep. Keep the release point unchanged.
      const lift = THREE.MathUtils.smoothstep(u, .06, .48);
      toss.x += .15 * lift;
      toss.y += .085 * lift;
    }
    this.arm('Left', 1, toss.lerp(left, retract), new V(.26, -.78, -.55).applyAxisAngle(up, chestYaw * .42),
      -.12, -1.5 + retract * 1.15);

    const { upperQ, foreQ, handQ } = pose;
    if (!upperQ || !foreQ || !handQ) return pose;
    this.orient('RightArm', upperQ);
    this.orient('RightForeArm', foreQ);
    this.orient('RightHand', handQ);
    this.group.updateMatrixWorld(true);
    return pose;
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  public dispose(): void {
    this.disposed = true;
    for (const mat of this.disposableMaterials) mat.dispose();
    this.disposableMaterials = [];
    if (this.modelRoot) {
      this.group.remove(this.modelRoot);
      this.modelRoot = null;
    }
  }
}
