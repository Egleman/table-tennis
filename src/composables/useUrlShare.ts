import type { AppMode, MakeSpinConfig, ReceiverConfig, RubberType, SpinLevel } from '../physics/types';
import type { Lang, SkillLevel } from '../i18n/translations';

export interface UrlStateSnapshot {
  lang?: Lang;
  mode?: AppMode;
  level?: SkillLevel;
  serve?: string;
  spinLevel?: SpinLevel;
  pitch?: number;
  yaw?: number;
  speed?: number;
  brush?: number;
  rubber?: RubberType;
  elev?: number;
  azim?: number;
  arm?: 'right' | 'left';
}

const VALID_MODES: AppMode[] = ['receive', 'make_spin', 'training'];
const VALID_RUBBERS: RubberType[] = ['inverted', 'short_pips', 'long_pips', 'antispin'];

function parseNum(v: string | null, min: number, max: number): number | undefined {
  if (v === null) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n)) return undefined;
  return Math.max(min, Math.min(max, n));
}

declare global {
  interface Window {
    __SEO_PRESET__?: Partial<UrlStateSnapshot>;
  }
}

export function readStateFromUrl(): UrlStateSnapshot {
  const params = new URLSearchParams(window.location.search);
  const seo = window.__SEO_PRESET__ || {};
  const out: UrlStateSnapshot = { ...seo };

  const lang = params.get('lang');
  if (lang === 'ru' || lang === 'en') out.lang = lang;

  const mode = params.get('mode') as AppMode | null;
  if (mode && VALID_MODES.includes(mode)) out.mode = mode;

  const level = params.get('level');
  if (level === 'beginner' || level === 'expert') out.level = level;

  const serve = params.get('serve');
  if (serve) out.serve = serve;

  const spin = params.get('spin');
  if (spin === 'soft' || spin === 'normal' || spin === 'strong') out.spinLevel = spin;

  const pitch = parseNum(params.get('pitch'), -50, 55);
  if (pitch !== undefined) out.pitch = pitch;
  const yaw = parseNum(params.get('yaw'), -45, 45);
  if (yaw !== undefined) out.yaw = yaw;
  const speed = parseNum(params.get('speed'), 0, 8.4);
  if (speed !== undefined) out.speed = speed;
  const brush = parseNum(params.get('brush'), -2.4, 2.4);
  if (brush !== undefined) out.brush = brush;
  const elev = parseNum(params.get('elev'), -60, 50);
  if (elev !== undefined) out.elev = elev;
  const azim = parseNum(params.get('azim'), -65, 65);
  if (azim !== undefined) out.azim = azim;

  const rubber = params.get('rubber') as RubberType | null;
  if (rubber && VALID_RUBBERS.includes(rubber)) out.rubber = rubber;

  const arm = params.get('arm');
  if (arm === 'right' || arm === 'left') out.arm = arm;

  return out;
}

export function buildShareUrl(opts: {
  lang: Lang;
  mode: AppMode;
  level: SkillLevel;
  serveId: string;
  spinLevel?: SpinLevel;
  makeSpinId: string;
  receiver: ReceiverConfig;
  makeSpin: MakeSpinConfig;
}): string {
  const url = new URL(window.location.href);
  url.search = '';
  const p = url.searchParams;
  p.set('lang', opts.lang);
  p.set('mode', opts.mode);
  if (opts.level === 'expert') p.set('level', 'expert');

  if (opts.mode === 'make_spin') {
    p.set('serve', opts.makeSpinId);
    p.set('pitch', String(Math.round(opts.makeSpin.pitchDeg)));
    p.set('yaw', String(Math.round(opts.makeSpin.yawDeg)));
    p.set('elev', String(Math.round(opts.makeSpin.swingElevationDeg)));
    p.set('azim', String(Math.round(opts.makeSpin.swingAzimuthDeg)));
    p.set('speed', opts.makeSpin.swingSpeed.toFixed(1));
    p.set('rubber', opts.makeSpin.rubber);
    p.set('arm', opts.makeSpin.armSide ?? 'right');
  } else {
    p.set('serve', opts.serveId);
    if (opts.spinLevel && opts.spinLevel !== 'normal') p.set('spin', opts.spinLevel);
    p.set('pitch', String(Math.round(opts.receiver.pitchDeg)));
    p.set('yaw', String(Math.round(opts.receiver.yawDeg)));
    p.set('speed', opts.receiver.forwardSpeed.toFixed(1));
    p.set('brush', opts.receiver.verticalBrush.toFixed(1));
    p.set('rubber', opts.receiver.rubber);
  }
  return url.toString();
}
