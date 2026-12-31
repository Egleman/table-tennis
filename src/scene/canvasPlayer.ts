import { Vector3 as V } from 'three';
import type { ServerCharacter } from './ServerCharacter';

interface ScreenPoint { x: number; y: number; depth: number; visible: boolean }

// Software projection of the Xbot joints. Each section is a tapered set of
// elliptical rings. Draw back to front so a far arm can pass behind the chest.
export function drawPlayer(ctx: CanvasRenderingContext2D, project: (p: V) => ScreenPoint, rig: ServerCharacter) {
  const point = (name: string) => rig.point(name);
  const parts: { depth: number; paint: () => void }[] = [];
  function section(a: V, b: V, radii: number[], width?: V, aspect = 1) {
    const axis = b.clone().sub(a).normalize();
    const x = (width?.clone() ?? new V(0, 0, 1)).projectOnPlane(axis);
    if (x.lengthSq() < .001) x.set(1, 0, 0).projectOnPlane(axis);
    x.normalize();
    const z = x.clone().cross(axis).multiplyScalar(aspect);
    // Taper both caps into the neighbouring joint to keep bent knees,
    // hips and shoulders closed when viewed along the limb.
    const rings = [0, ...radii, 0].map((radius, i) => {
      const t = (i - 1) / (radii.length - 1);
      const center = a.clone().lerp(b, Math.max(0, Math.min(1, t)));
      if (t < 0) center.addScaledVector(axis, -radii[0] * .6);
      if (t > 1) center.addScaledVector(axis, radii[radii.length - 1] * .6);
      return Array.from({length: 12}, (_, j) => {
        const angle = j * Math.PI / 6;
        return project(center.clone().addScaledVector(x, radius * Math.cos(angle))
          .addScaledVector(z, radius * Math.sin(angle)));
      });
    });
    const depth = project(a.clone().lerp(b, .5)).depth;
    parts.push({ depth, paint() {
      ctx.beginPath();
      for (let i = 1; i < rings.length; i++) {
        const row = rings[i], prev = rings[i - 1];
        for (let j = 0; j < row.length; j++) {
          const k = (j + 1) % row.length;
          const p = prev[j], q = prev[k], r = row[k], s = row[j];
          if (!p.visible || !q.visible || !r.visible || !s.visible) continue;
          const area = (r.x - p.x) * (s.y - q.y) - (r.y - p.y) * (s.x - q.x);
          if (area <= 0) continue;
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(q.x, q.y);
          ctx.lineTo(r.x, r.y);
          ctx.lineTo(s.x, s.y);
          ctx.closePath();
        }
      }
      ctx.fill();
      ctx.stroke();
    }});
  }
  const shoulders = point('LeftArm').sub(point('RightArm'));
  const hips = point('Hips');
  const neck = point('Neck');
  section(hips.clone().lerp(neck, -.2), neck, [.112,.155,.15,.13,.115,.12,.15,.18,.19,.16,.065], shoulders, .62);
  section(neck, point('Head'), [.055,.06,.055]);
  const head = point('Head');
  const eyes = point('LeftEye').lerp(point('RightEye'), .5);
  const crown = point('HeadTop_End');
  section(head.clone().lerp(crown, -.2), crown, [.025,.067,.082,.09,.092,.084,.063,.01],
    point('LeftEye').sub(point('RightEye')), 1.15);
  section(eyes.clone().lerp(head, .08), eyes.clone().lerp(head, -.12), [.019,.014,.003]);
  for (const side of ['Left', 'Right']) {
    const joint = (name: string) => point(side + name);
    section(joint('UpLeg'), joint('Leg'), [.073,.091,.088,.08,.07,.059,.054]);
    section(joint('Leg'), joint('Foot'), [.055,.062,.064,.053,.041,.035]);
    section(joint('Foot'), joint('Toe_End'), [.05,.06,.057,.044,.01]);
    section(joint('Arm'), joint('ForeArm'), [.052,.071,.064,.057,.05,.043]);
    section(joint('ForeArm'), joint('Hand'), [.044,.051,.048,.041,.033,.026]);
    section(joint('Hand'), joint('HandMiddle1'), [.028,.039,.043,.033],
      joint('HandIndex1').sub(joint('HandPinky1')), .66);
    if (side === 'Left') section(joint('HandMiddle1'), joint('HandMiddle3'), [.033,.031,.018],
      joint('HandIndex1').sub(joint('HandPinky1')), .44);
  }
  ctx.save();
  ctx.fillStyle = '#0c1024';
  ctx.strokeStyle = '#697bea';
  ctx.lineWidth = .68;
  ctx.lineJoin = 'round';
  for (const part of parts.sort((a,b) => b.depth - a.depth)) part.paint();
  ctx.restore();
}
