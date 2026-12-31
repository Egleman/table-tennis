<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import {
  Play,
  Pause,
  RotateCcw,
  Sparkles,
  Shuffle,
  Eye,
  EyeOff,
  Camera,
  GraduationCap,
  Sliders,
  CheckCircle2,
  XCircle,
  Disc,
  Share2,
  Heart,
  Check,
  MessageSquarePlus,
  HelpCircle,
} from 'lucide-vue-next';
import SpinReview from './components/SpinReview.vue';
import type { SpinLevel } from './physics/types';
import ContactDiagram from './components/ContactDiagram.vue';
import MobileBottomPanel from './components/MobileBottomPanel.vue';
import SupportModal from './components/SupportModal.vue';
import FeedbackModal from './components/FeedbackModal.vue';
import OnboardingTour from './components/OnboardingTour.vue';
import SeoGuidePanel from './components/SeoGuidePanel.vue';
import {
  EN_RUBBERS,
  EN_SERVES,
  UI_TEXT,
  type Lang,
  type SkillLevel,
} from './i18n/translations';
import { buildShareUrl, readStateFromUrl } from './composables/useUrlShare';
import { MAKE_SPIN_PRESETS } from './physics/makeSpin';
import { RUBBER_LIST, RUBBERS, SERVE_PRESETS, withSpinLevel } from './physics/serves';
import {
  computeTrajectoryFan,
  findOptimalAngles,
  sampleAtTime,
  simulateMakeSpin,
  simulateServeAndReturn,
} from './physics/simulation';
import type {
  AppMode,
  MakeSpinConfig,
  MakeSpinPreset,
  ReceiverConfig,
  RubberType,
  ServePreset,
  Vec3,
} from './physics/types';
import {
  TableTennisScene,
  type CameraPreset,
  type SceneVisualOptions,
  type ViewportMouseMode,
} from './scene/TableTennisScene';
import { Canvas3DRenderer } from './scene/Canvas3DRenderer';

interface SceneController {
  setVisualOptions(opts: Partial<SceneVisualOptions>): void;
  updateSimulation(
    serve: ServePreset,
    config: ReceiverConfig,
    sim: ReturnType<typeof simulateServeAndReturn>,
    fan: ReturnType<typeof computeTrajectoryFan>
  ): void;
  updateMakeSpin(
    startPos: Vec3,
    config: MakeSpinConfig,
    sim: ReturnType<typeof simulateMakeSpin>,
    presetId?: string
  ): void;
  setTime(t: number): void;
  setCameraPreset(preset: CameraPreset): void;
  setCameraFocus(target: Vec3, offset: Vec3): void;
  dispose(): void;
}

function isWebGLHealthy(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    return !!gl && !gl.isContextLost();
  } catch {
    return false;
  }
}

// --- State ---
const lang = ref<Lang>('ru');
const skillLevel = ref<SkillLevel>('expert');
const supportModalOpen = ref(false);
const supportModalShownOnce = ref(false);
const feedbackModalOpen = ref(false);
const helpTourOpen = ref(false);
let supportAutoTimer: number | null = null;

watch(supportModalOpen, (isOpen) => {
  if (isOpen) {
    supportModalShownOnce.value = true;
    if (supportAutoTimer !== null) {
      window.clearTimeout(supportAutoTimer);
      supportAutoTimer = null;
    }
  }
});
const shareCopied = ref(false);
const t = computed(() => UI_TEXT[lang.value]);

const appMode = ref<AppMode>('receive');
const selectedServeId = ref<string>(SERVE_PRESETS[0].id);
const selectedMakeSpinId = ref<string>(MAKE_SPIN_PRESETS[0].id);
const trainingMode = computed(() => appMode.value === 'training');
const isMakeSpinMode = computed(() => appMode.value === 'make_spin');
const revealServeInfo = ref(false);

// Quiz ("Return Quiz") state
const quizChecked = ref(false);
const quizScore = ref(0);
const quizTotal = ref(0);
const quizStreak = ref(0);
const quizBestStreak = ref(
  (() => {
    try {
      return Number(localStorage.getItem('ttspin3d_best_streak') || '0') || 0;
    } catch {
      return 0;
    }
  })()
);
const quizHideReturn = computed(() => trainingMode.value && !quizChecked.value);

const receiver = reactive<ReceiverConfig>({
  pitchDeg: 10,
  yawDeg: 0,
  forwardSpeed: 2.2,
  verticalBrush: 0.0,
  rubber: 'inverted',
});

const makeSpin = reactive<MakeSpinConfig>({
  ...MAKE_SPIN_PRESETS[0].config,
  rubber: 'inverted',
  armSide: 'right',
});

// Hydrate initial state from shared URL parameters (if present)
const initialUrl = readStateFromUrl();
const spinLevel = ref<SpinLevel>(initialUrl.spinLevel ?? 'normal');
if (initialUrl.lang) lang.value = initialUrl.lang;
if (initialUrl.level) skillLevel.value = initialUrl.level;
if (initialUrl.mode) appMode.value = initialUrl.mode;
if (initialUrl.serve) {
  if (appMode.value === 'make_spin') {
    const found = MAKE_SPIN_PRESETS.find((p) => p.id === initialUrl.serve);
    if (found) {
      selectedMakeSpinId.value = found.id;
      Object.assign(makeSpin, found.config);
    }
  } else if (SERVE_PRESETS.some((s) => s.id === initialUrl.serve)) {
    selectedServeId.value = initialUrl.serve;
  }
}
if (appMode.value === 'make_spin') {
  if (initialUrl.pitch !== undefined) makeSpin.pitchDeg = initialUrl.pitch;
  if (initialUrl.yaw !== undefined) makeSpin.yawDeg = initialUrl.yaw;
  if (initialUrl.elev !== undefined) makeSpin.swingElevationDeg = initialUrl.elev;
  if (initialUrl.azim !== undefined) makeSpin.swingAzimuthDeg = initialUrl.azim;
  if (initialUrl.speed !== undefined) makeSpin.swingSpeed = initialUrl.speed;
  if (initialUrl.rubber) makeSpin.rubber = initialUrl.rubber;
  if (initialUrl.arm) makeSpin.armSide = initialUrl.arm;
} else {
  if (initialUrl.pitch !== undefined) receiver.pitchDeg = initialUrl.pitch;
  if (initialUrl.yaw !== undefined) receiver.yawDeg = initialUrl.yaw;
  if (initialUrl.speed !== undefined) receiver.forwardSpeed = initialUrl.speed;
  if (initialUrl.brush !== undefined) receiver.verticalBrush = initialUrl.brush;
  if (initialUrl.rubber) receiver.rubber = initialUrl.rubber;
}

// Visual options
const showFan = ref(false);
const showSpinVectors = ref(true);
const showNoSpinGhost = ref(true);
const activeCamera = ref<CameraPreset>('receiver');
const mouseMode = ref<ViewportMouseMode>('camera');

function toggleLang() {
  lang.value = lang.value === 'ru' ? 'en' : 'ru';
  document.documentElement.lang = lang.value;
}

const currentShareUrl = computed(() =>
  buildShareUrl({
    lang: lang.value,
    mode: appMode.value,
    level: skillLevel.value,
    serveId: selectedServeId.value,
    spinLevel: spinLevel.value,
    makeSpinId: selectedMakeSpinId.value,
    receiver,
    makeSpin,
  })
);

async function shareCurrentSetup() {
  const url = currentShareUrl.value;
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    window.history.replaceState(null, '', url);
  }
  shareCopied.value = true;
  setTimeout(() => {
    shareCopied.value = false;
  }, 2200);
}

function getServeName(id: string, fallbackRu: string): string {
  return lang.value === 'en' ? (EN_SERVES[id]?.name ?? fallbackRu) : fallbackRu;
}

function getRubberShortName(id: RubberType): string {
  return lang.value === 'en' ? EN_RUBBERS[id].shortName : RUBBERS[id].shortName;
}

function getRubberDesc(id: RubberType): string {
  return lang.value === 'en' ? EN_RUBBERS[id].description : RUBBERS[id].description;
}

const currentServeText = computed(() => {
  const s = currentServe.value;
  if (lang.value === 'en' && EN_SERVES[s.id]) return EN_SERVES[s.id];
  return {
    name: s.name,
    description: s.description,
    howToRead: s.howToRead,
    returnTip: s.returnTip,
    brushHint: '',
  };
});

const currentMakeSpinText = computed(() => {
  const p = currentMakeSpinPreset.value;
  if (lang.value === 'en' && EN_SERVES[p.id]) return EN_SERVES[p.id];
  return {
    name: p.name,
    description: p.description,
    brushHint: p.brushHint,
  };
});

let lastCanvasTapMs = 0;
let lastCanvasTapPos = { x: 0, y: 0 };
let touchStartPos = { x: 0, y: 0 };
let touchWasGesture = false;

function onViewportTouchStart(e: TouchEvent) {
  if (e.touches.length > 1) {
    touchWasGesture = true;
    lastCanvasTapMs = 0;
    return;
  }
  const t0 = e.touches[0];
  touchStartPos = { x: t0.clientX, y: t0.clientY };
  touchWasGesture = false;
}

function onViewportTouchMove(e: TouchEvent) {
  if (e.touches.length > 1) {
    touchWasGesture = true;
    lastCanvasTapMs = 0;
    return;
  }
  const t0 = e.touches[0];
  if (Math.hypot(t0.clientX - touchStartPos.x, t0.clientY - touchStartPos.y) > 12) {
    touchWasGesture = true;
    lastCanvasTapMs = 0;
  }
}

function onViewportTouchEnd(e: TouchEvent) {
  if (e.touches.length > 0 || touchWasGesture) {
    if (e.touches.length === 0) touchWasGesture = false;
    return;
  }
  const t0 = e.changedTouches[0];
  if (!t0) return;
  const now = performance.now();
  const dist = Math.hypot(t0.clientX - lastCanvasTapPos.x, t0.clientY - lastCanvasTapPos.y);
  if (now - lastCanvasTapMs < 300 && dist < 36) {
    setCamera(activeCamera.value);
    lastCanvasTapMs = 0;
  } else {
    lastCanvasTapMs = now;
    lastCanvasTapPos = { x: t0.clientX, y: t0.clientY };
  }
}

// Timeline & playback state
const currentTime = ref(0);
const isPlaying = ref(true);
const playbackSpeed = ref(0.25); // default slow-mo 1/4x so spin & bounce are easy to see
const speedOptions = [
  { label: '1/50x', value: 0.02 },
  { label: '1/20x', value: 0.05 },
  { label: '1/10x', value: 0.1 },
  { label: '1/4x', value: 0.25 },
  { label: '1/2x', value: 0.5 },
  { label: '1x', value: 1.0 },
];

// Computed serve & physics simulation
const currentServe = computed<ServePreset>(
  () => withSpinLevel(
    SERVE_PRESETS.find((s) => s.id === selectedServeId.value) ?? SERVE_PRESETS[0],
    spinLevel.value
  )
);

const currentMakeSpinPreset = computed<MakeSpinPreset>(
  () => MAKE_SPIN_PRESETS.find((s) => s.id === selectedMakeSpinId.value) ?? MAKE_SPIN_PRESETS[0]
);

const simResult = computed(() => {
  if (isMakeSpinMode.value) {
    return simulateMakeSpin(currentMakeSpinPreset.value.startPos, makeSpin, { lang: lang.value });
  }
  return simulateServeAndReturn(currentServe.value, receiver, { lang: lang.value });
});

const makeSpinForwardForDiagram = computed(() => {
  const el = (makeSpin.swingElevationDeg * Math.PI) / 180;
  return Math.cos(el) * makeSpin.swingSpeed * 0.5;
});
const makeSpinVerticalForDiagram = computed(() => {
  const el = (makeSpin.swingElevationDeg * Math.PI) / 180;
  return Math.sin(el) * makeSpin.swingSpeed * 0.5;
});

const fanTrajectories = computed(() => {
  if (!showFan.value || isMakeSpinMode.value) return [];
  return computeTrajectoryFan(currentServe.value, receiver, 'pitch', 15);
});

const currentSample = computed(() => sampleAtTime(simResult.value, currentTime.value));

const currentSpinRps = computed(() => {
  const s = currentSample.value.spin;
  return Math.round(Math.hypot(s.x, s.y, s.z) / (2 * Math.PI));
});

const currentPhaseLabel = computed(() => {
  if (currentSample.value.phase === 'serve_dwell') {
    return t.value.phaseDwell;
  }
  if (isMakeSpinMode.value) {
    switch (currentSample.value.phase) {
      case 'serve_toss':
        return t.value.phaseTossMake;
      case 'return_flight':
        return t.value.phaseFlightMake;
      case 'return_after_bounce':
        return t.value.phaseBounceMake;
      default:
        return t.value.phaseDone;
    }
  }
  switch (currentSample.value.phase) {
    case 'serve_toss':
      return t.value.phaseToss;
    case 'serve_flight_1':
      return t.value.phaseFlight1;
    case 'serve_flight_2':
      return t.value.phaseFlight2;
    case 'serve_after_bounce':
      return t.value.phaseBounce1;
    case 'return_flight':
      return t.value.phaseReturn;
    case 'return_after_bounce':
      return t.value.phaseReturnBounce;
    default:
      return t.value.phaseDone;
  }
});

const outcomeBadge = computed(() => {
  switch (simResult.value.outcome) {
    case 'in':
      return {
        label: isMakeSpinMode.value ? t.value.outcomeInMake : t.value.outcomeInReceive,
        cls: 'badge-in',
        ok: true,
      };
    case 'net':
      return { label: t.value.outcomeNet, cls: 'badge-out', ok: false };
    case 'long':
      return { label: t.value.outcomeLong, cls: 'badge-out', ok: false };
    case 'wide_left':
      return { label: t.value.outcomeLeft, cls: 'badge-out', ok: false };
    case 'wide_right':
      return { label: t.value.outcomeRight, cls: 'badge-out', ok: false };
    case 'short':
      return { label: t.value.outcomeShort, cls: 'badge-out', ok: false };
  }
});

// Timeline markers as percentage (0..100) with anti-overlap spacing
const timelineMarkers = computed(() => {
  const isEn = lang.value === 'en';
  const total = simResult.value.totalTime || 1;
  const ev = simResult.value.events;
  const raw: { label: string; pct: number; time: number; color: string }[] = [
    { label: isEn ? 'Toss' : 'Подброс', pct: 0, time: 0, color: '#94a3b8' },
  ];
  if (ev.serveHitTime > 0) {
    raw.push({
      label: isEn ? 'Serve' : 'Подача',
      pct: (ev.serveHitTime / total) * 100,
      time: ev.serveHitTime,
      color: '#ef4444',
    });
  }
  if (ev.serverBounceTime !== null) {
    raw.push({
      label: isEn ? 'Bounce 1' : 'Отскок 1',
      pct: (ev.serverBounceTime / total) * 100,
      time: ev.serverBounceTime,
      color: '#34d399',
    });
  }
  if (ev.receiverBounceTime !== null) {
    raw.push({
      label: isEn ? 'Bounce 2' : 'Отскок 2',
      pct: (ev.receiverBounceTime / total) * 100,
      time: ev.receiverBounceTime,
      color: '#22d3ee',
    });
  }
  if (ev.contactTime !== null && !isMakeSpinMode.value) {
    raw.push({
      label: isEn ? 'Return' : 'Ваш приём',
      pct: (ev.contactTime / total) * 100,
      time: ev.contactTime,
      color: '#f59e0b',
    });
  }
  if (ev.returnBounceTime !== null) {
    raw.push({
      label: isEn ? 'Landed' : 'Попадание',
      pct: (ev.returnBounceTime / total) * 100,
      time: ev.returnBounceTime,
      color: '#22c55e',
    });
  } else if (ev.netHitTime !== null) {
    raw.push({
      label: isEn ? 'Net' : 'Сетка',
      pct: (ev.netHitTime / total) * 100,
      time: ev.netHitTime,
      color: '#ef4444',
    });
  }

  // Spread labels horizontally by at least 10% so they never collide
  const spaced = raw.map((item) => ({ ...item, displayPct: Math.min(95, Math.max(4, item.pct)) }));
  for (let i = 1; i < spaced.length; i++) {
    if (spaced[i].displayPct - spaced[i - 1].displayPct < 10.5) {
      spaced[i].displayPct = Math.min(96, spaced[i - 1].displayPct + 10.5);
    }
  }
  return spaced;
});

// --- 3D Scene Integration (kept OUTSIDE Vue reactivity!) ---
const viewportRef = ref<HTMLElement | null>(null);
let sceneEngine: SceneController | null = null;
let playRaf = 0;
let lastFrameMs = 0;

function syncSceneSimulation() {
  if (!sceneEngine) return;
  if (isMakeSpinMode.value) {
    sceneEngine.updateMakeSpin(
      currentMakeSpinPreset.value.startPos,
      makeSpin,
      simResult.value,
      currentMakeSpinPreset.value.id
    );
  } else {
    sceneEngine.updateSimulation(
      currentServe.value,
      receiver,
      simResult.value,
      fanTrajectories.value
    );
  }
  if (currentTime.value > simResult.value.totalTime) {
    currentTime.value = simResult.value.totalTime;
  }
  sceneEngine.setTime(currentTime.value);
}

function tickPlayback(now: number) {
  playRaf = requestAnimationFrame(tickPlayback);
  if (!isPlaying.value) {
    lastFrameMs = now;
    return;
  }
  if (lastFrameMs === 0) lastFrameMs = now;
  const dtSec = Math.min(0.05, (now - lastFrameMs) / 1000);
  lastFrameMs = now;

  const total = simResult.value.totalTime;
  if (total <= 0) return;
  const loopLimit = quizHideReturn.value
    ? Math.max(0.25, (simResult.value.events.contactTime ?? total) - 0.015)
    : total;

  // Automatic cinematic bullet-time slow-motion right around the racket-ball contact
  // (just like spin-bench: slows down ~8x as the rubber brushes and spins up the ball!)
  let effectiveSpeed = playbackSpeed.value;
  const hitT = simResult.value.events.serveHitTime;
  const distToServeHit = Math.abs(currentTime.value - hitT);
  if (distToServeHit < 0.075 && playbackSpeed.value > 0.04) {
    const proximity = Math.cos((distToServeHit / 0.075) * (Math.PI / 2)); // 1 at contact, 0 at edge
    const slowFactor = 1 - 0.86 * proximity * proximity; // down to 0.14x right at brush!
    effectiveSpeed = Math.max(0.025, playbackSpeed.value * slowFactor);
  }

  let nextT = currentTime.value + dtSec * effectiveSpeed;
  if (nextT >= loopLimit) {
    nextT = 0; // loop smoothly
  }
  currentTime.value = nextT;
  sceneEngine?.setTime(nextT);
}

function handleRacketDrag(deltaPitch: number, deltaYaw: number) {
  receiver.pitchDeg = Math.round(Math.max(-45, Math.min(55, receiver.pitchDeg + deltaPitch)));
  receiver.yawDeg = Math.round(Math.max(-45, Math.min(45, receiver.yawDeg + deltaYaw)));
}

onMounted(() => {
  if (viewportRef.value) {
    if (isWebGLHealthy()) {
      try {
        sceneEngine = new TableTennisScene(viewportRef.value, handleRacketDrag);
      } catch {
        viewportRef.value.innerHTML = '';
        sceneEngine = new Canvas3DRenderer(viewportRef.value, handleRacketDrag);
      }
    } else {
      sceneEngine = new Canvas3DRenderer(viewportRef.value, handleRacketDrag);
    }
    sceneEngine.setVisualOptions({
      showFan: showFan.value,
      showSpinVectors: showSpinVectors.value,
      showNoSpinGhost: showNoSpinGhost.value,
      hideReturnPreview: quizHideReturn.value,
      lang: lang.value,
      mouseMode: mouseMode.value,
    });
    syncSceneSimulation();
    currentTime.value = 0;
    sceneEngine.setTime(0);
  }
  playRaf = requestAnimationFrame(tickPlayback);

  // Gently prompt to support the project once after 60s on the page
  supportAutoTimer = window.setTimeout(() => {
    if (!supportModalShownOnce.value && !feedbackModalOpen.value) {
      supportModalOpen.value = true;
    }
    supportAutoTimer = null;
  }, 60_000);
});

onBeforeUnmount(() => {
  if (supportAutoTimer !== null) {
    window.clearTimeout(supportAutoTimer);
    supportAutoTimer = null;
  }
  cancelAnimationFrame(playRaf);
  sceneEngine?.dispose();
  sceneEngine = null;
});

watch([simResult, fanTrajectories], () => {
  syncSceneSimulation();
});

watch([showFan, showSpinVectors, showNoSpinGhost, mouseMode, quizHideReturn, lang], () => {
  sceneEngine?.setVisualOptions({
    showFan: showFan.value,
    showSpinVectors: showSpinVectors.value,
    showNoSpinGhost: showNoSpinGhost.value,
    hideReturnPreview: quizHideReturn.value,
    lang: lang.value,
    mouseMode: mouseMode.value,
  });
  syncSceneSimulation();
});

function submitQuizAttempt() {
  if (!trainingMode.value || quizChecked.value) return;
  quizChecked.value = true;
  revealServeInfo.value = true;
  quizTotal.value += 1;
  if (simResult.value.outcome === 'in') {
    quizScore.value += 1;
    quizStreak.value += 1;
    if (quizStreak.value > quizBestStreak.value) {
      quizBestStreak.value = quizStreak.value;
      try {
        localStorage.setItem('ttspin3d_best_streak', String(quizBestStreak.value));
      } catch {
        // ignore storage errors
      }
    }
  } else {
    quizStreak.value = 0;
  }
  const contactT = simResult.value.events.contactTime ?? 0.35;
  currentTime.value = Math.max(0, contactT - 0.14);
  isPlaying.value = true;
}

function nextQuizRound() {
  quizChecked.value = false;
  revealServeInfo.value = false;
  resetRacket();
  pickRandomServe();
}

// --- Actions ---
function selectServe(id: string) {
  selectedServeId.value = id;
  revealServeInfo.value = false;
  currentTime.value = 0;
  isPlaying.value = true;
}

function selectMakeSpinPreset(id: string) {
  selectedMakeSpinId.value = id;
  const preset = MAKE_SPIN_PRESETS.find((p) => p.id === id) ?? MAKE_SPIN_PRESETS[0];
  makeSpin.pitchDeg = preset.config.pitchDeg;
  makeSpin.yawDeg = preset.config.yawDeg;
  makeSpin.swingElevationDeg = preset.config.swingElevationDeg;
  makeSpin.swingAzimuthDeg = preset.config.swingAzimuthDeg;
  makeSpin.swingSpeed = preset.config.swingSpeed;
  currentTime.value = 0;
  isPlaying.value = true;
  activeCamera.value = 'contact';
  sceneEngine?.setCameraFocus(preset.startPos, preset.cameraOffset);
}

function setMode(mode: AppMode) {
  appMode.value = mode;
  revealServeInfo.value = false;
  quizChecked.value = false;
  currentTime.value = 0;
  isPlaying.value = true;
  if (mode === 'training') {
    setCamera('receiver');
    resetRacket();
    pickRandomServe();
  } else if (mode === 'make_spin') {
    mouseMode.value = 'camera';
    activeCamera.value = 'contact';
    const preset = currentMakeSpinPreset.value;
    sceneEngine?.setCameraFocus(preset.startPos, preset.cameraOffset);
  } else {
    setCamera('receiver');
  }
}

function pickRandomServe() {
  const others = SERVE_PRESETS.filter((s) => s.id !== selectedServeId.value);
  const next = others[Math.floor(Math.random() * others.length)] ?? SERVE_PRESETS[0];
  selectServe(next.id);
}

function applyOptimalAngles() {
  const best = findOptimalAngles(currentServe.value, receiver);
  receiver.pitchDeg = best.pitchDeg;
  receiver.yawDeg = best.yawDeg;
}

const activeStrokePreset = computed<'push' | 'block' | 'loop' | null>(() => {
  if (
    receiver.pitchDeg === 30 &&
    receiver.yawDeg === 0 &&
    Math.abs(receiver.forwardSpeed - 2.6) < 0.05 &&
    Math.abs(receiver.verticalBrush - -0.9) < 0.05
  ) {
    return 'push';
  }
  if (
    receiver.pitchDeg === 0 &&
    receiver.yawDeg === 0 &&
    Math.abs(receiver.forwardSpeed - 1.2) < 0.05 &&
    Math.abs(receiver.verticalBrush) < 0.05
  ) {
    return 'block';
  }
  if (
    receiver.pitchDeg === -14 &&
    receiver.yawDeg === 0 &&
    Math.abs(receiver.forwardSpeed - 2.6) < 0.05 &&
    Math.abs(receiver.verticalBrush - 1.4) < 0.05
  ) {
    return 'loop';
  }
  return null;
});

function applyReturnStyle(style: 'push' | 'block' | 'loop') {
  // Set canonical real-world stroke mechanics WITHOUT auto-solving angle,
  // so you immediately see which stroke works vs which fails against the current serve!
  if (style === 'push') {
    receiver.pitchDeg = 30;
    receiver.yawDeg = 0;
    receiver.forwardSpeed = 2.6;
    receiver.verticalBrush = -0.9; // открытая ракетка, движение вперёд-вниз (подрезка)
  } else if (style === 'block') {
    receiver.pitchDeg = 0;
    receiver.yawDeg = 0;
    receiver.forwardSpeed = 1.2;
    receiver.verticalBrush = 0.0; // ровная вертикальная подставка (0°/0°)
  } else {
    receiver.pitchDeg = -14;
    receiver.yawDeg = 0;
    receiver.forwardSpeed = 2.6;
    receiver.verticalBrush = 1.4; // закрытая ракетка, мах вперёд-вверх (накат/топспин)
  }
}

function resetRacket() {
  receiver.pitchDeg = 0;
  receiver.yawDeg = 0;
  receiver.forwardSpeed = 2.2;
  receiver.verticalBrush = 0;
}

function setRubber(id: RubberType) {
  if (isMakeSpinMode.value) {
    makeSpin.rubber = id;
  } else {
    receiver.rubber = id;
  }
}

function setCamera(preset: CameraPreset) {
  activeCamera.value = preset;
  if (isMakeSpinMode.value && preset === 'contact') {
    const p = currentMakeSpinPreset.value;
    sceneEngine?.setCameraFocus(p.startPos, p.cameraOffset);
    return;
  }
  sceneEngine?.setCameraPreset(preset);
}

function onScrubInput(e: Event) {
  const val = parseFloat((e.target as HTMLInputElement).value);
  isPlaying.value = false;
  currentTime.value = val;
  sceneEngine?.setTime(val);
}

function jumpToTime(t: number) {
  isPlaying.value = false;
  currentTime.value = t;
  sceneEngine?.setTime(t);
}

function togglePlay() {
  if (!isPlaying.value && currentTime.value >= simResult.value.totalTime - 0.01) {
    currentTime.value = 0;
  }
  isPlaying.value = !isPlaying.value;
}
</script>

<template>
  <div class="app-shell">
    <!-- Desktop Header -->
    <header class="top-bar">
      <div class="brand">
        <div class="brand-dot"></div>
        <div>
          <span class="brand-title">{{ t.brandTitle }}</span>
          <span class="brand-sub">{{ t.brandSub }}</span>
        </div>
      </div>

      <div class="top-actions">
        <button
          class="pill-btn"
          :class="{ active: appMode === 'make_spin', 'active-amber': appMode === 'make_spin' }"
          @click="setMode('make_spin')"
        >
          <Disc :size="15" />
          {{ t.modeMakeSpin }}
        </button>
        <button
          class="pill-btn"
          :class="{ active: appMode === 'receive' }"
          @click="setMode('receive')"
        >
          <Sliders :size="15" />
          {{ t.modeReceive }}
        </button>
        <button
          class="pill-btn"
          :class="{ active: appMode === 'training' }"
          @click="setMode('training')"
        >
          <GraduationCap :size="15" />
          {{ t.modeTrainingFull }}
        </button>

        <div class="divider-v"></div>

        <div class="fan-axis-switch" title="Уровень настроек / Skill level">
          <button :class="{ active: skillLevel === 'beginner' }" @click="skillLevel = 'beginner'">
            {{ t.levelBeginner }}
          </button>
          <button :class="{ active: skillLevel === 'expert' }" @click="skillLevel = 'expert'">
            {{ t.levelExpert }}
          </button>
        </div>

        <label v-if="isMakeSpinMode" class="toggle-chip">
          <input type="checkbox" v-model="showNoSpinGhost" />
          <span>{{ t.compareNoSpin }}</span>
        </label>

        <label class="toggle-chip">
          <input type="checkbox" v-model="showSpinVectors" />
          <span>{{ t.spinVectors }}</span>
        </label>

        <div class="divider-v"></div>

        <button class="pill-btn" @click="shareCurrentSetup" :title="t.share">
          <component :is="shareCopied ? Check : Share2" :size="14" />
          {{ shareCopied ? t.copied : t.share }}
        </button>

        <button class="pill-btn" @click="feedbackModalOpen = true" :title="t.feedbackTitle">
          <MessageSquarePlus :size="14" />
          {{ t.feedbackBtn }}
        </button>

        <button class="pill-btn" @click="helpTourOpen = true" :title="t.helpBtn">
          <HelpCircle :size="14" />
        </button>

        <button class="pill-btn lang-btn" @click="toggleLang">
          {{ lang === 'ru' ? 'EN' : 'RU' }}
        </button>

        <button class="pill-btn support-btn" @click="supportModalOpen = true">
          <Heart :size="14" />
          {{ t.support }}
        </button>
      </div>
    </header>

    <!-- Main Workspace -->
    <main class="workspace">
      <!-- Desktop Left Control Sidebar -->
      <aside class="sidebar">
        <!-- Outcome Banner (hidden until checked in Quiz mode) -->
        <section v-if="quizHideReturn" class="panel outcome-panel badge-quiz">
          <div class="outcome-header">
            <GraduationCap :size="20" />
            <strong>{{ t.quizWaitingTitle }}</strong>
          </div>
          <p class="outcome-text">{{ t.quizWaitingText }}</p>
        </section>
        <section v-else class="panel outcome-panel" :class="outcomeBadge.cls">
          <div class="outcome-header">
            <component :is="outcomeBadge.ok ? CheckCircle2 : XCircle" :size="20" />
            <strong>{{ outcomeBadge.label }}</strong>
          </div>
          <p class="outcome-text">{{ simResult.explanation }}</p>
        </section>

        <!-- Racket Sliders: Make the Spin vs Receive -->
        <section v-if="isMakeSpinMode" class="panel">
          <div class="panel-head">
            <h3>{{ t.yourServeTitle }}</h3>
            <div class="head-btns">
              <div class="fan-axis-switch">
                <button :class="{ active: makeSpin.armSide === 'right' }" @click="makeSpin.armSide = 'right'">
                  {{ t.rightHand }}
                </button>
                <button :class="{ active: makeSpin.armSide === 'left' }" @click="makeSpin.armSide = 'left'">
                  {{ t.leftHand }}
                </button>
              </div>
              <button class="mini-btn" @click="selectMakeSpinPreset(selectedMakeSpinId)" :title="t.resetPreset">
                <RotateCcw :size="13" />
                {{ t.resetPreset }}
              </button>
            </div>
          </div>

          <div class="slider-group">
            <div class="slider-label">
              <span>{{ t.pitchShort }}</span>
              <span class="slider-val">
                {{ makeSpin.pitchDeg > 0 ? `+${makeSpin.pitchDeg}° (${t.openAbbr})` : makeSpin.pitchDeg < 0 ? `${makeSpin.pitchDeg}° (${t.closeAbbr})` : `0° (${t.vertAbbr})` }}
              </span>
            </div>
            <input type="range" min="-50" max="55" step="1" v-model.number="makeSpin.pitchDeg" />
          </div>

          <div class="slider-group">
            <div class="slider-label">
              <span>{{ t.yawShort }}</span>
              <span class="slider-val">
                {{ makeSpin.yawDeg > 0 ? `+${makeSpin.yawDeg}° (${t.rightAbbr})` : makeSpin.yawDeg < 0 ? `${makeSpin.yawDeg}° (${t.leftAbbr})` : `0° (${t.straightAbbr})` }}
              </span>
            </div>
            <input type="range" min="-45" max="45" step="1" v-model.number="makeSpin.yawDeg" />
          </div>

          <template v-if="skillLevel === 'expert'">
            <div class="slider-group">
              <div class="slider-label">
                <span>{{ t.swingElevLabel }}</span>
                <span class="slider-val">
                  {{ makeSpin.swingElevationDeg > 0 ? `+${makeSpin.swingElevationDeg}° (${t.upAbbr})` : makeSpin.swingElevationDeg < 0 ? `${makeSpin.swingElevationDeg}° (${t.downAbbr})` : `0° (${t.flatAbbr})` }}
                </span>
              </div>
              <input type="range" min="-60" max="50" step="1" v-model.number="makeSpin.swingElevationDeg" />
            </div>

            <div class="slider-group">
              <div class="slider-label">
                <span>{{ t.swingAzimLabel }}</span>
                <span class="slider-val">
                  {{ makeSpin.swingAzimuthDeg > 0 ? `+${makeSpin.swingAzimuthDeg}° (${t.rightAbbr})` : makeSpin.swingAzimuthDeg < 0 ? `${makeSpin.swingAzimuthDeg}° (${t.leftAbbr})` : `0° (${t.straightAbbr})` }}
                </span>
              </div>
              <input type="range" min="-65" max="65" step="1" v-model.number="makeSpin.swingAzimuthDeg" />
            </div>

            <div class="slider-group">
              <div class="slider-label">
                <span>{{ t.swingSpeedLabel }}</span>
                <span class="slider-val">{{ makeSpin.swingSpeed.toFixed(1) }} {{ t.msUnit }}</span>
              </div>
              <input type="range" min="2.8" max="8.4" step="0.2" v-model.number="makeSpin.swingSpeed" />
            </div>
          </template>
        </section>

        <section v-else class="panel">
          <div class="panel-head">
            <h3>{{ t.racketTitle }}</h3>
            <div class="head-btns">
              <button v-if="!quizHideReturn" class="mini-btn accent" @click="applyOptimalAngles">
                <Sparkles :size="13" />
                {{ t.autoAngle }}
              </button>
              <button class="mini-btn" @click="resetRacket">
                <RotateCcw :size="13" />
              </button>
            </div>
          </div>

          <div class="presets-caption">{{ t.presetsCaption }}</div>
          <div class="stroke-presets">
            <button
              class="stroke-btn"
              :class="{ active: activeStrokePreset === 'push' }"
              @click="applyReturnStyle('push')"
            >
              {{ t.presetPush }}
            </button>
            <button
              class="stroke-btn"
              :class="{ active: activeStrokePreset === 'block' }"
              @click="applyReturnStyle('block')"
            >
              {{ t.presetBlock }}
            </button>
            <button
              class="stroke-btn"
              :class="{ active: activeStrokePreset === 'loop' }"
              @click="applyReturnStyle('loop')"
            >
              {{ t.presetLoop }}
            </button>
          </div>

          <div class="slider-group">
            <div class="slider-label">
              <span>{{ t.pitchLabel }}</span>
              <span class="slider-val">
                {{ receiver.pitchDeg > 0 ? `+${receiver.pitchDeg}° (${t.openAbbr})` : receiver.pitchDeg < 0 ? `${receiver.pitchDeg}° (${t.closeAbbr})` : `0° (${t.vertAbbr})` }}
              </span>
            </div>
            <input
              type="range"
              min="-45"
              max="55"
              step="1"
              v-model.number="receiver.pitchDeg"
            />
            <div class="slider-hints">
              <span>{{ t.closeHint }}</span>
              <span>0°</span>
              <span>{{ t.openHint }}</span>
            </div>
          </div>

          <div class="slider-group">
            <div class="slider-label">
              <span>{{ t.yawLabel }}</span>
              <span class="slider-val">
                {{ receiver.yawDeg > 0 ? `+${receiver.yawDeg}° (${t.rightAbbr})` : receiver.yawDeg < 0 ? `${receiver.yawDeg}° (${t.leftAbbr})` : `0° (${t.straightAbbr})` }}
              </span>
            </div>
            <input
              type="range"
              min="-45"
              max="45"
              step="1"
              v-model.number="receiver.yawDeg"
            />
            <div class="slider-hints">
              <span>{{ t.leftHint }}</span>
              <span>{{ t.straightHint }}</span>
              <span>{{ t.rightHint }}</span>
            </div>
          </div>

          <template v-if="skillLevel === 'expert'">
            <div class="slider-group">
              <div class="slider-label">
                <span>{{ t.forwardSpeedLabel }}</span>
                <span class="slider-val">{{ receiver.forwardSpeed.toFixed(1) }} {{ t.msUnit }}</span>
              </div>
              <input
                type="range"
                min="0"
                max="3.6"
                step="0.1"
                v-model.number="receiver.forwardSpeed"
              />
              <div class="slider-hints">
                <span>{{ t.blockSpeedHint }}</span>
                <span>{{ t.medSpeedHint }}</span>
                <span>{{ t.fastSpeedHint }}</span>
              </div>
            </div>

            <div class="slider-group">
              <div class="slider-label">
                <span>{{ t.verticalBrushLabel }}</span>
                <span class="slider-val">
                  {{ receiver.verticalBrush > 0 ? `+${receiver.verticalBrush.toFixed(1)} ${t.upAbbr}` : receiver.verticalBrush < 0 ? `${receiver.verticalBrush.toFixed(1)} ${t.downAbbr}` : `0 (${t.blockAbbr})` }}
                </span>
              </div>
              <input
                type="range"
                min="-2.4"
                max="2.4"
                step="0.1"
                v-model.number="receiver.verticalBrush"
              />
              <div class="slider-hints">
                <span>{{ t.pushBrushHint }}</span>
                <span>{{ t.blockAbbr }}</span>
                <span>{{ t.loopBrushHint }}</span>
              </div>
            </div>
          </template>
          <p v-else class="rubber-desc">{{ t.beginnerNote }}</p>
        </section>

        <!-- 2D Contact Schematic (Expert mode) -->
        <section v-if="skillLevel === 'expert'" class="panel">
          <div class="panel-head">
            <h3>{{ t.diagramTitle }}</h3>
            <span class="muted-tag">{{ currentSpinRps }} {{ t.rpsUnit }}</span>
          </div>
          <ContactDiagram
            v-if="isMakeSpinMode"
            :lang="lang"
            v-model:pitch-deg="makeSpin.pitchDeg"
            v-model:yaw-deg="makeSpin.yawDeg"
            :forward-speed="makeSpinForwardForDiagram"
            :vertical-brush="makeSpinVerticalForDiagram"
            :sim="simResult"
          />
          <ContactDiagram
            v-else
            :lang="lang"
            v-model:pitch-deg="receiver.pitchDeg"
            v-model:yaw-deg="receiver.yawDeg"
            :forward-speed="receiver.forwardSpeed"
            :vertical-brush="receiver.verticalBrush"
            :sim="simResult"
          />
          <div class="mini-legend">
            <span><i class="dot yellow"></i> {{ t.legendAngle }}</span>
            <span><i class="dot white"></i> {{ t.legendHand }}</span>
            <span><i class="dot red"></i> {{ t.legendSpin }}</span>
          </div>
        </section>

        <!-- Rubber Selector (Expert mode) -->
        <section v-if="skillLevel === 'expert'" class="panel">
          <div class="panel-head">
            <h3>{{ t.rubberTitle }}</h3>
          </div>
          <div class="rubber-grid">
            <button
              v-for="r in RUBBER_LIST"
              :key="r.id"
              class="rubber-btn"
              :class="{ active: (isMakeSpinMode ? makeSpin.rubber : receiver.rubber) === r.id }"
              @click="setRubber(r.id)"
            >
              {{ getRubberShortName(r.id) }}
            </button>
          </div>
          <p class="rubber-desc">{{ getRubberDesc(isMakeSpinMode ? makeSpin.rubber : receiver.rubber) }}</p>
        </section>

        <!-- Serve Info / Breakdown -->
        <section v-if="isMakeSpinMode" class="panel serve-info">
          <div class="panel-head">
            <h3>{{ currentMakeSpinText.name }}</h3>
          </div>
          <p class="info-line">{{ currentMakeSpinText.description }}</p>
          <p class="info-line tip">
            <strong>{{ t.brushLabel }}</strong> {{ currentMakeSpinText.brushHint }}
          </p>
        </section>
        <section v-else class="panel serve-info">
          <div class="panel-head">
            <h3>
              {{ trainingMode && !revealServeInfo ? t.hiddenServeTitle : currentServeText.name }}
            </h3>
            <button
              v-if="trainingMode"
              class="mini-btn"
              @click="revealServeInfo = !revealServeInfo"
            >
              <component :is="revealServeInfo ? EyeOff : Eye" :size="13" />
              {{ revealServeInfo ? t.hideBreakdown : t.showBreakdown }}
            </button>
          </div>

          <template v-if="!trainingMode || revealServeInfo">
            <p class="info-line">{{ currentServeText.description }}</p>
            <p class="info-line">
              <strong>{{ t.howToRead }}</strong> {{ currentServeText.howToRead }}
            </p>
            <p class="info-line tip">
              <strong>{{ t.tipLabel }}</strong> {{ currentServeText.returnTip }}
            </p>
          </template>
          <template v-else>
            <p class="info-line">{{ t.trainingPrompt }}</p>
          </template>
        </section>

        <!-- Persistent SEO Guide & Internal Links (stays in DOM after Vue mount) -->
        <SeoGuidePanel
          :lang="lang"
          :serve-id="isMakeSpinMode ? selectedMakeSpinId : selectedServeId"
          :rubber="isMakeSpinMode ? makeSpin.rubber : receiver.rubber"
        />
      </aside>

      <!-- Right 3D Stage + Timeline + Serve Strip -->
      <section class="stage-column">
        <!-- 3D Viewport -->
        <div class="viewport-wrapper">
          <div
            ref="viewportRef"
            class="viewport-canvas"
            @dblclick="setCamera(activeCamera)"
            @touchstart.passive="onViewportTouchStart"
            @touchmove.passive="onViewportTouchMove"
            @touchend="onViewportTouchEnd"
          ></div>

          <!-- Top-Left Camera & Mouse Mode Controls -->
          <div class="overlay-top-left">
            <div class="cam-row">
              <div class="cam-bar">
                <Camera :size="14" class="cam-icon" />
                <button :class="{ active: activeCamera === 'receiver' }" @click="setCamera('receiver')">
                  {{ isMakeSpinMode ? t.camServer : t.camReceiver }}
                </button>
                <button v-if="!isMakeSpinMode" :class="{ active: activeCamera === 'opponent' }" @click="setCamera('opponent')">
                  {{ t.camOpponent }}
                </button>
                <button :class="{ active: activeCamera === 'contact' }" @click="setCamera('contact')">
                  {{ isMakeSpinMode ? t.camHandBall : t.camContact }}
                </button>
                <button :class="{ active: activeCamera === 'side' }" @click="setCamera('side')">
                  {{ t.camSide }}
                </button>
                <button :class="{ active: activeCamera === 'top' }" @click="setCamera('top')">
                  {{ t.camTop }}
                </button>
              </div>

              <div v-if="!isMakeSpinMode" class="cam-bar mode-bar">
                <span class="mode-label">{{ t.mouseLabel }}</span>
                <button :class="{ active: mouseMode === 'camera' }" @click="mouseMode = 'camera'">
                  {{ t.mouseCamera }}
                </button>
                <button :class="{ active: mouseMode === 'racket', 'active-racket': mouseMode === 'racket' }" @click="mouseMode = 'racket'">
                  {{ t.mouseRacket }}
                </button>
              </div>

              <!-- Mobile-only utility buttons (pinned top-right on mobile) -->
            </div>
            <div class="viewport-hint">
              {{ mouseMode === 'racket' ? t.hintRacket : t.hintCamera }}
            </div>
          </div>

          <div class="cam-bar mobile-util-bar">
            <button @click="helpTourOpen = true" :title="t.helpBtn">
              <HelpCircle :size="13" />
            </button>
            <button @click="shareCurrentSetup" :title="t.share">
              <component :is="shareCopied ? Check : Share2" :size="13" />
            </button>
            <button @click="feedbackModalOpen = true" :title="t.feedbackTitle">
              <MessageSquarePlus :size="13" />
            </button>
            <button @click="toggleLang">{{ lang === 'ru' ? 'EN' : 'RU' }}</button>
            <button class="support-mini" @click="supportModalOpen = true" :title="t.supportFull">
              🏓
            </button>
          </div>

          <!-- Top-Right 3D Legend (desktop) -->
          <div class="overlay-top-right">
            <div class="legend-item"><i class="dot red"></i> {{ t.legendOpponent }}</div>
            <div class="legend-item"><i class="dot cyan"></i> {{ t.legendYou }}</div>
            <div class="legend-item"><i class="dot green"></i> {{ t.legendServe }}</div>
            <div class="legend-item"><i class="dot amber"></i> {{ t.legendReturn }}</div>
          </div>

          <SpinReview
            v-if="!isMakeSpinMode && !quizHideReturn && simResult.contact"
            :serve="currentServe" :sim="simResult" :receiver="receiver" :lang="lang"
            v-model:level="spinLevel" v-model:yaw="receiver.yawDeg"
            @inspect="jumpToTime(simResult.events.contactTime ?? 0)"
            @replay="currentTime = 0; isPlaying = true"
          />

          <!-- Bottom-Left Live Phase Pill -->
          <div class="overlay-bottom-left">
            <span class="phase-pill">{{ currentPhaseLabel }}</span>
            <span class="time-pill">{{ currentTime.toFixed(2) }} {{ t.secUnit }} / {{ simResult.totalTime.toFixed(2) }} {{ t.secUnit }}</span>
          </div>

          <!-- Mobile-only compact live outcome pill -->
          <div v-if="quizHideReturn" class="overlay-bottom-right badge-quiz">
            <GraduationCap :size="14" />
            <span>{{ t.quizHiddenOutcome }}</span>
          </div>
          <div v-else class="overlay-bottom-right" :class="outcomeBadge.cls">
            <component :is="outcomeBadge.ok ? CheckCircle2 : XCircle" :size="14" />
            <span>{{ outcomeBadge.label }}</span>
          </div>
        </div>

        <!-- Dedicated Mobile CapCut-style Dock (<= 900px) -->
        <div class="mobile-only-dock">
          <MobileBottomPanel
            :lang="lang"
            v-model:skill-level="skillLevel"
            :app-mode="appMode"
            :selected-serve-id="selectedServeId"
            :selected-make-spin-id="selectedMakeSpinId"
            :current-serve="currentServe"
            :current-make-spin-preset="currentMakeSpinPreset"
            :receiver="receiver"
            :make-spin="makeSpin"
            :sim-result="simResult"
            :current-time="currentTime"
            :is-playing="isPlaying"
            v-model:playback-speed="playbackSpeed"
            :speed-options="speedOptions"
            v-model:reveal-serve-info="revealServeInfo"
            v-model:show-spin-vectors="showSpinVectors"
            v-model:show-no-spin-ghost="showNoSpinGhost"
            :current-spin-rps="currentSpinRps"
            :make-spin-forward-for-diagram="makeSpinForwardForDiagram"
            :make-spin-vertical-for-diagram="makeSpinVerticalForDiagram"
            :active-stroke-preset="activeStrokePreset"
            :outcome-badge="outcomeBadge"
            :quiz-checked="quizChecked"
            :quiz-score="quizScore"
            :quiz-total="quizTotal"
            :quiz-streak="quizStreak"
            :quiz-best-streak="quizBestStreak"
            @set-mode="setMode"
            @select-serve="selectServe"
            @select-make-spin-preset="selectMakeSpinPreset"
            @pick-random-serve="pickRandomServe"
            @apply-optimal-angles="applyOptimalAngles"
            @apply-return-style="applyReturnStyle"
            @reset-racket="resetRacket"
            @set-rubber="setRubber"
            @toggle-play="togglePlay"
            @jump-to-time="jumpToTime"
            @scrub="(val) => { isPlaying = false; currentTime = val; sceneEngine?.setTime(val); }"
            @submit-quiz="submitQuizAttempt"
            @next-quiz="nextQuizRound"
          />
        </div>

        <!-- Scrubbable Timeline Bar -->
        <div class="timeline-bar">
          <div class="timeline-controls">
            <button class="play-btn" @click="togglePlay" :title="isPlaying ? 'Пауза' : 'Воспроизвести'">
              <component :is="isPlaying ? Pause : Play" :size="18" />
            </button>
            <button class="icon-btn" @click="jumpToTime(0)" title="В начало подачи">
              <RotateCcw :size="15" />
            </button>
            <div class="speed-group">
              <button
                v-for="sp in speedOptions"
                :key="sp.value"
                class="speed-btn"
                :class="{ active: playbackSpeed === sp.value }"
                @click="playbackSpeed = sp.value"
              >
                {{ sp.label }}
              </button>
            </div>
          </div>

          <div class="scrubber-wrap">
            <input
              type="range"
              class="timeline-scrubber"
              min="0"
              :max="simResult.totalTime || 1"
              step="0.002"
              :value="currentTime"
              @input="onScrubInput"
            />
            <div class="markers-track">
              <button
                v-for="m in timelineMarkers"
                :key="m.label"
                class="marker-chip"
                :style="{ left: `${m.displayPct}%` }"
                @click="jumpToTime(m.time)"
                :title="`Перейти к: ${m.label}`"
              >
                <span class="marker-dot" :style="{ background: m.color }"></span>
                <span class="marker-label">{{ m.label }}</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Quiz Control Bar (in Return Quiz mode — hides serve list so there are zero spoilers!) -->
        <div v-if="trainingMode" class="serves-strip quiz-strip">
          <div class="quiz-bar-inner">
            <div class="quiz-stats">
              <span class="quiz-stat-pill">
                {{ t.quizRound }} <strong>#{{ quizTotal + (quizChecked ? 0 : 1) }}</strong>
              </span>
              <span class="quiz-stat-pill">
                {{ t.quizScore }}: <strong>{{ quizScore }} / {{ quizTotal }}</strong>
              </span>
              <span class="quiz-stat-pill streak">
                {{ t.quizStreak }}: <strong>{{ quizStreak }}</strong> ({{ t.quizBest }}: {{ quizBestStreak }})
              </span>
              <span v-if="quizChecked" class="quiz-reveal-name">
                🏓 {{ currentServeText.name }}
              </span>
            </div>
            <div class="quiz-actions">
              <button
                v-if="!quizChecked"
                class="quiz-primary-btn"
                @click="submitQuizAttempt"
              >
                🏓 {{ t.quizCheckBtn }}
              </button>
              <button
                v-else
                class="quiz-primary-btn next"
                @click="nextQuizRound"
              >
                {{ t.quizNextBtn }}
              </button>
            </div>
          </div>
        </div>

        <!-- Serve Presets Strip (desktop: Receive & Make-Spin modes) -->
        <div v-else class="serves-strip">
          <div class="serves-head">
            <span class="serves-title">
              {{ isMakeSpinMode ? t.servesTitleMake : t.servesTitleReceive }}
            </span>
            <div class="serves-head-actions">
              <button class="random-btn" @click="currentTime = 0; isPlaying = true">
                <RotateCcw :size="13" />
                {{ t.replayServe }}
              </button>
              <button v-if="!isMakeSpinMode" class="random-btn" @click="pickRandomServe">
                <Shuffle :size="14" />
                {{ t.randomServe }}
              </button>
            </div>
          </div>
          <div v-if="isMakeSpinMode" class="serves-list">
            <button
              v-for="preset in MAKE_SPIN_PRESETS"
              :key="preset.id"
              class="serve-pill"
              :class="{ active: selectedMakeSpinId === preset.id }"
              @click="selectMakeSpinPreset(preset.id)"
            >
              {{ getServeName(preset.id, preset.name) }}
            </button>
          </div>
          <div v-else class="serves-list">
            <button
              v-for="serve in SERVE_PRESETS"
              :key="serve.id"
              class="serve-pill"
              :class="{ active: selectedServeId === serve.id }"
              @click="selectServe(serve.id)"
            >
              {{ trainingMode && !revealServeInfo && selectedServeId === serve.id ? t.hiddenPill : getServeName(serve.id, serve.name) }}
            </button>
          </div>
        </div>
      </section>
    </main>

    <!-- Support Developer Modal -->
    <SupportModal :open="supportModalOpen" :lang="lang" @close="supportModalOpen = false" />

    <!-- Feedback & Suggestions Modal -->
    <FeedbackModal
      :open="feedbackModalOpen"
      :lang="lang"
      :current-setup-url="currentShareUrl"
      @close="feedbackModalOpen = false"
    />

    <!-- First-Visit Onboarding & Contextual Mode Tips -->
    <OnboardingTour
      :lang="lang"
      :app-mode="appMode"
      v-model:force-welcome-open="helpTourOpen"
    />
  </div>
</template>

<style scoped>
.app-shell {
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  background: var(--bg-main);
}

/* Header */
.top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 18px;
  background: var(--bg-panel);
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
  flex-wrap: wrap;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
}

.brand-dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: linear-gradient(135deg, #38bdf8, #f59e0b);
  box-shadow: 0 0 12px rgba(56, 189, 248, 0.7);
}

.brand-title {
  font-weight: 700;
  font-size: 16px;
  letter-spacing: -0.01em;
  margin-right: 10px;
}

.brand-sub {
  font-size: 12.5px;
  color: var(--text-muted);
}

.top-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-card);
  color: var(--text-muted);
  font-size: 12.5px;
  font-weight: 500;
  transition: all 0.15s;
}

.pill-btn:hover {
  color: var(--text-main);
  border-color: rgba(56, 189, 248, 0.45);
}

.pill-btn.active {
  background: rgba(56, 189, 248, 0.16);
  border-color: var(--accent);
  color: #e0f2fe;
}

.pill-btn.active-amber {
  background: rgba(245, 158, 11, 0.22);
  border-color: var(--accent-amber);
  color: #fef3c7;
}

.divider-v {
  width: 1px;
  height: 22px;
  background: var(--border);
  margin: 0 4px;
}

.toggle-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: var(--text-muted);
  cursor: pointer;
  user-select: none;
}

.fan-axis-switch {
  display: inline-flex;
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: 7px;
  overflow: hidden;
}

.fan-axis-switch button {
  border: none;
  background: transparent;
  color: var(--text-muted);
  font-size: 11.5px;
  padding: 4px 8px;
}

.fan-axis-switch button.active {
  background: rgba(56, 189, 248, 0.22);
  color: #e0f2fe;
}

/* Main Workspace */
.workspace {
  display: grid;
  grid-template-columns: clamp(440px, 34vw, 540px) 1fr;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

/* Left Sidebar */
.sidebar {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  background: var(--bg-panel);
  border-right: 1px solid var(--border);
  overflow-y: auto;
}

.panel {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 11px 12px;
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.panel-head h3 {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: #e2e8f0;
}

.head-btns {
  display: flex;
  gap: 6px;
}

.mini-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  font-size: 12px;
  border-radius: 7px;
  border: 1px solid var(--border);
  background: rgba(15, 23, 42, 0.7);
  color: var(--text-muted);
  white-space: nowrap;
}

.mini-btn:hover {
  color: var(--text-main);
  border-color: rgba(148, 163, 184, 0.4);
}

.mini-btn.accent {
  background: rgba(245, 158, 11, 0.16);
  border-color: rgba(245, 158, 11, 0.5);
  color: #fde68a;
}

.mini-btn.accent:hover {
  background: rgba(245, 158, 11, 0.28);
}

/* Outcome Banner — fixed min-height so sliders & diagrams never jump when text changes */
.outcome-panel {
  border-width: 1px;
  min-height: 92px;
  display: flex;
  flex-direction: column;
  justify-content: center;
}
.outcome-panel.badge-in {
  background: rgba(22, 163, 74, 0.14);
  border-color: rgba(34, 197, 94, 0.45);
}
.outcome-panel.badge-out {
  background: rgba(239, 68, 68, 0.12);
  border-color: rgba(239, 68, 68, 0.42);
}
.outcome-panel.badge-quiz {
  background: rgba(56, 189, 248, 0.12);
  border-color: rgba(56, 189, 248, 0.42);
}
.badge-quiz .outcome-header {
  color: #7dd3fc;
}

.outcome-header {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  margin-bottom: 4px;
}

.badge-in .outcome-header {
  color: #4ade80;
}
.badge-out .outcome-header {
  color: #f87171;
}

.outcome-text {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.45;
  color: #cbd5e1;
}

/* Stroke preset quick buttons */
.presets-caption {
  font-size: 11px;
  color: #64748b;
  margin-bottom: 5px;
}

.stroke-presets {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  margin-bottom: 12px;
}

.stroke-btn {
  padding: 6px 6px;
  border-radius: 7px;
  border: 1px solid var(--border);
  background: rgba(15, 23, 42, 0.7);
  color: var(--text-muted);
  font-size: 11.5px;
  font-weight: 500;
  white-space: nowrap;
  transition: all 0.14s;
}

.stroke-btn:hover {
  color: var(--text-main);
  border-color: rgba(56, 189, 248, 0.45);
}

.stroke-btn.active {
  background: rgba(56, 189, 248, 0.18);
  border-color: var(--accent);
  color: #e0f2fe;
}

/* Sliders */
.slider-group {
  margin-bottom: 11px;
}
.slider-group:last-child {
  margin-bottom: 0;
}

.slider-label {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  margin-bottom: 4px;
  color: #cbd5e1;
  white-space: nowrap;
}

.slider-val {
  font-weight: 600;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.slider-group input[type='range'] {
  width: 100%;
  margin: 0;
}

.slider-hints {
  display: flex;
  justify-content: space-between;
  font-size: 10.5px;
  color: #64748b;
  margin-top: 2px;
}

/* Diagram legend */
.muted-tag {
  font-size: 11px;
  color: #2dd4bf;
  background: rgba(45, 212, 191, 0.12);
  padding: 2px 7px;
  border-radius: 99px;
}

.mini-legend {
  display: flex;
  justify-content: space-between;
  margin-top: 7px;
  font-size: 10.5px;
  color: var(--text-muted);
}

/* Rubber buttons */
.rubber-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 5px;
  margin-bottom: 7px;
}

.rubber-btn {
  padding: 6px 4px;
  border-radius: 7px;
  border: 1px solid var(--border);
  background: rgba(15, 23, 42, 0.65);
  color: var(--text-muted);
  font-size: 11.5px;
  font-weight: 500;
}

.rubber-btn.active {
  background: rgba(56, 189, 248, 0.18);
  border-color: var(--accent);
  color: #e0f2fe;
}

.rubber-desc {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.4;
  color: var(--text-muted);
}

/* Serve info */
.info-line {
  margin: 0 0 6px;
  font-size: 12px;
  line-height: 1.45;
  color: #cbd5e1;
}
.info-line:last-child {
  margin-bottom: 0;
}
.info-line.tip {
  color: #fde68a;
}

/* Right Stage Column */
.stage-column {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.viewport-wrapper {
  position: relative;
  flex: 1;
  min-height: 280px;
  background: #090d16;
  overflow: hidden;
}

.viewport-canvas {
  width: 100%;
  height: 100%;
  touch-action: none;
}

/* Floating Overlays */
.overlay-top-left {
  position: absolute;
  top: 12px;
  left: 12px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  pointer-events: none;
}

.cam-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.mode-label {
  font-size: 11.5px;
  color: var(--text-muted);
  padding: 0 4px 0 6px;
}

.cam-bar button.active-racket {
  background: rgba(250, 204, 21, 0.24);
  color: #fef08a;
}

.cam-bar {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 6px;
  background: rgba(15, 23, 42, 0.82);
  backdrop-filter: blur(8px);
  border: 1px solid var(--border);
  border-radius: 9px;
  pointer-events: auto;
}

.cam-icon {
  color: var(--text-muted);
  margin: 0 4px;
}

.cam-bar button {
  border: none;
  background: transparent;
  color: var(--text-muted);
  font-size: 12px;
  padding: 4px 8px;
  border-radius: 6px;
}

.cam-bar button:hover {
  color: var(--text-main);
}

.cam-bar button.active {
  background: rgba(56, 189, 248, 0.22);
  color: #e0f2fe;
}

.viewport-hint {
  font-size: 11px;
  color: rgba(148, 163, 184, 0.78);
  padding-left: 4px;
}

.overlay-top-right {
  position: absolute;
  top: 12px;
  right: 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 10px;
  background: rgba(15, 23, 42, 0.76);
  backdrop-filter: blur(8px);
  border: 1px solid var(--border);
  border-radius: 9px;
  font-size: 11.5px;
  color: #cbd5e1;
  pointer-events: none;
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 7px;
}

.dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
.dot.green { background: #34d399; }
.dot.amber { background: #f59e0b; }
.dot.red { background: #ef4444; }
.dot.cyan { background: #38bdf8; }
.dot.yellow { background: #facc15; }
.dot.white { background: #f8fafc; }
.dot.teal { background: #2dd4bf; }

.overlay-bottom-left {
  position: absolute;
  bottom: 12px;
  left: 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  pointer-events: none;
}

.phase-pill,
.time-pill {
  padding: 5px 10px;
  border-radius: 99px;
  background: rgba(15, 23, 42, 0.82);
  border: 1px solid var(--border);
  font-size: 12px;
  color: #e2e8f0;
}

.time-pill {
  color: var(--accent-amber);
  font-variant-numeric: tabular-nums;
}

/* Timeline Bar */
.timeline-bar {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 16px 14px;
  background: var(--bg-panel);
  border-top: 1px solid var(--border);
  flex-shrink: 0;
}

.timeline-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.play-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  border: none;
  background: var(--accent-amber);
  color: #0f172a;
  transition: transform 0.1s;
}

.play-btn:hover {
  transform: scale(1.06);
}

.icon-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-card);
  color: var(--text-muted);
}

.icon-btn:hover {
  color: var(--text-main);
}

.speed-group {
  display: inline-flex;
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
}

.speed-btn {
  border: none;
  background: transparent;
  color: var(--text-muted);
  font-size: 11.5px;
  padding: 5px 8px;
}

.speed-btn.active {
  background: rgba(245, 158, 11, 0.22);
  color: #fde68a;
}

.scrubber-wrap {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  padding-bottom: 18px;
}

.timeline-scrubber {
  width: 100%;
  accent-color: var(--accent-amber);
  height: 6px;
}

.markers-track {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 18px;
}

.marker-chip {
  position: absolute;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: none;
  background: transparent;
  color: #94a3b8;
  font-size: 10.5px;
  padding: 0 3px;
  white-space: nowrap;
}

.marker-chip:hover {
  color: #f8fafc;
}

.marker-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

/* Bottom Serves Strip */
.serves-strip {
  padding: 10px 16px 12px;
  background: #0c1220;
  border-top: 1px solid var(--border);
  flex-shrink: 0;
}

.serves-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
  gap: 8px;
}

.serves-head-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.serves-title {
  font-size: 12px;
  color: var(--text-muted);
  font-weight: 500;
}

.random-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 7px;
  border: 1px solid rgba(56, 189, 248, 0.35);
  background: rgba(56, 189, 248, 0.1);
  color: #bae6fd;
  font-size: 12px;
}

.random-btn:hover {
  background: rgba(56, 189, 248, 0.2);
}

.serves-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.serve-pill {
  padding: 6px 11px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-card);
  color: #cbd5e1;
  font-size: 12.5px;
  font-weight: 500;
  transition: all 0.12s;
}

.serve-pill:hover {
  border-color: rgba(245, 158, 11, 0.55);
  color: #fff;
}

.quiz-bar-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.quiz-stats {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.quiz-stat-pill {
  padding: 5px 10px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-card);
  color: var(--text-muted);
  font-size: 12.5px;
}

.quiz-stat-pill strong {
  color: #f8fafc;
}

.quiz-stat-pill.streak strong {
  color: #fde68a;
}

.quiz-reveal-name {
  font-size: 13px;
  font-weight: 600;
  color: #7dd3fc;
  padding-left: 4px;
}

.quiz-primary-btn {
  padding: 9px 18px;
  border-radius: 10px;
  border: none;
  background: var(--accent-amber);
  color: #0f172a;
  font-size: 13.5px;
  font-weight: 700;
  transition: transform 0.1s;
}

.quiz-primary-btn:hover {
  transform: scale(1.03);
}

.quiz-primary-btn.next {
  background: #38bdf8;
}

.serve-pill.active {
  background: var(--accent-amber);
  border-color: var(--accent-amber);
  color: #0f172a;
  font-weight: 600;
}

.pill-btn.lang-btn {
  font-weight: 700;
  min-width: 38px;
  justify-content: center;
}

.pill-btn.support-btn {
  background: rgba(245, 158, 11, 0.16);
  border-color: rgba(245, 158, 11, 0.45);
  color: #fde68a;
}

.pill-btn.support-btn:hover {
  background: rgba(245, 158, 11, 0.28);
  color: #fffbeb;
}

.mobile-only-dock,
.mobile-util-bar,
.overlay-bottom-right {
  display: none;
}

@media (max-width: 900px) {
  /* Dedicated Mobile Layout: 52dvh clean 3D viewport + 48dvh CapCut-style dock */
  .top-bar,
  .sidebar,
  .timeline-bar,
  .serves-strip,
  .viewport-hint,
  .overlay-top-right {
    display: none !important;
  }

  .workspace {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }

  .stage-column {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;
  }

  .viewport-wrapper {
    flex: 0 0 50dvh;
    min-height: 240px;
    max-height: 54dvh;
  }

  .mobile-only-dock {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }

  .overlay-top-left {
    top: 8px;
    left: 8px;
    right: 152px;
  }

  .cam-row {
    flex-wrap: nowrap;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
    gap: 6px;
    pointer-events: auto;
  }

  .cam-row::-webkit-scrollbar {
    display: none;
  }

  .cam-bar {
    flex-shrink: 0;
    padding: 3px 4px;
    gap: 2px;
  }

  .cam-bar button {
    font-size: 11px;
    padding: 4px 7px;
    white-space: nowrap;
  }

  .mobile-util-bar {
    position: absolute;
    top: 8px;
    right: 8px;
    z-index: 5;
    display: inline-flex;
    padding: 3px 4px;
    gap: 2px;
  }

  .mobile-util-bar .support-mini {
    background: rgba(245, 158, 11, 0.22);
    color: #fef3c7;
  }

  .mode-label {
    display: none;
  }

  .overlay-bottom-left {
    bottom: 8px;
    left: 8px;
    gap: 5px;
  }

  .phase-pill {
    padding: 3px 8px;
    font-size: 10.5px;
    max-width: 55vw;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .time-pill {
    display: none;
  }

  .overlay-bottom-right {
    position: absolute;
    bottom: 8px;
    right: 8px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 9px;
    border-radius: 99px;
    font-size: 11px;
    font-weight: 600;
    pointer-events: none;
    backdrop-filter: blur(8px);
    border: 1px solid var(--border);
  }

  .overlay-bottom-right.badge-in {
    background: rgba(22, 163, 74, 0.88);
    border-color: rgba(74, 222, 128, 0.75);
    color: #f0fdf4;
  }

  .overlay-bottom-right.badge-out {
    background: rgba(220, 38, 38, 0.88);
    border-color: rgba(248, 113, 113, 0.75);
    color: #fef2f2;
  }

  .overlay-bottom-right.badge-quiz {
    background: rgba(14, 116, 144, 0.9);
    border-color: rgba(56, 189, 248, 0.75);
    color: #e0f2fe;
  }
}

/* Landscape mobile: side-by-side split so phone users can flip horizontally too */
@media (max-width: 900px) and (orientation: landscape) and (max-height: 520px) {
  .stage-column {
    flex-direction: row;
  }

  .viewport-wrapper {
    flex: 1 1 56%;
    height: 100%;
    max-height: none;
    min-height: 0;
  }

  .mobile-only-dock {
    flex: 0 0 44%;
    height: 100%;
    border-left: 1px solid var(--border);
  }
}
</style>
