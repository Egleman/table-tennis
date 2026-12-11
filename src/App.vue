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
} from 'lucide-vue-next';
import ContactDiagram from './components/ContactDiagram.vue';
import { MAKE_SPIN_PRESETS } from './physics/makeSpin';
import { RUBBER_LIST, RUBBERS, SERVE_PRESETS } from './physics/serves';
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
const appMode = ref<AppMode>('receive');
const selectedServeId = ref<string>(SERVE_PRESETS[0].id);
const selectedMakeSpinId = ref<string>(MAKE_SPIN_PRESETS[0].id);
const trainingMode = computed(() => appMode.value === 'training');
const isMakeSpinMode = computed(() => appMode.value === 'make_spin');
const revealServeInfo = ref(false);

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

// Visual options
const showFan = ref(false);
const showSpinVectors = ref(true);
const showNoSpinGhost = ref(true);
const activeCamera = ref<CameraPreset>('receiver');
const mouseMode = ref<ViewportMouseMode>('camera');
const mobileTab = ref<'controls' | 'diagram' | 'info'>('controls');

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
  () => SERVE_PRESETS.find((s) => s.id === selectedServeId.value) ?? SERVE_PRESETS[0]
);

const currentMakeSpinPreset = computed<MakeSpinPreset>(
  () => MAKE_SPIN_PRESETS.find((s) => s.id === selectedMakeSpinId.value) ?? MAKE_SPIN_PRESETS[0]
);

const simResult = computed(() => {
  if (isMakeSpinMode.value) {
    return simulateMakeSpin(currentMakeSpinPreset.value.startPos, makeSpin);
  }
  return simulateServeAndReturn(currentServe.value, receiver);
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
    return 'Контакт: резина чиркает и закручивает мяч';
  }
  if (isMakeSpinMode.value) {
    switch (currentSample.value.phase) {
      case 'serve_toss':
        return 'Подброс мяча и замах вашей руки';
      case 'return_flight':
        return 'Полёт вашей подачи';
      case 'return_after_bounce':
        return 'Отскок на дальней стороне';
      default:
        return 'Завершено';
    }
  }
  switch (currentSample.value.phase) {
    case 'serve_toss':
      return 'Соперник подбрасывает мяч и замахивается';
    case 'serve_flight_1':
      return 'Подача соперника → к его столу';
    case 'serve_flight_2':
      return 'Полёт через сетку';
    case 'serve_after_bounce':
      return 'Отскок на вашей стороне';
    case 'return_flight':
      return 'Ваш приём → к сопернику';
    case 'return_after_bounce':
      return 'Отскок на стороне соперника';
    default:
      return 'Завершено';
  }
});

const outcomeBadge = computed(() => {
  switch (simResult.value.outcome) {
    case 'in':
      return { label: isMakeSpinMode.value ? 'ПОДАЧА В СТОЛ' : 'ПОПАЛ В СТОЛ', cls: 'badge-in', ok: true };
    case 'net':
      return { label: 'В СЕТКУ', cls: 'badge-out', ok: false };
    case 'long':
      return { label: 'ПЕРЕЛЁТ ЗА СТОЛ', cls: 'badge-out', ok: false };
    case 'wide_left':
      return { label: 'МИМО ВЛЕВО', cls: 'badge-out', ok: false };
    case 'wide_right':
      return { label: 'МИМО ВПРАВО', cls: 'badge-out', ok: false };
    case 'short':
      return { label: 'НЕ ДОЛЕТЕЛ', cls: 'badge-out', ok: false };
  }
});

// Timeline markers as percentage (0..100) with anti-overlap spacing
const timelineMarkers = computed(() => {
  const total = simResult.value.totalTime || 1;
  const ev = simResult.value.events;
  const raw: { label: string; pct: number; time: number; color: string }[] = [
    { label: 'Подброс', pct: 0, time: 0, color: '#94a3b8' },
  ];
  if (ev.serveHitTime > 0) {
    raw.push({
      label: 'Подача',
      pct: (ev.serveHitTime / total) * 100,
      time: ev.serveHitTime,
      color: '#ef4444',
    });
  }
  if (ev.serverBounceTime !== null) {
    raw.push({
      label: 'Отскок 1',
      pct: (ev.serverBounceTime / total) * 100,
      time: ev.serverBounceTime,
      color: '#34d399',
    });
  }
  if (ev.receiverBounceTime !== null) {
    raw.push({
      label: 'Отскок 2',
      pct: (ev.receiverBounceTime / total) * 100,
      time: ev.receiverBounceTime,
      color: '#22d3ee',
    });
  }
  if (ev.contactTime !== null && !isMakeSpinMode.value) {
    raw.push({
      label: 'Ваш приём',
      pct: (ev.contactTime / total) * 100,
      time: ev.contactTime,
      color: '#f59e0b',
    });
  }
  if (ev.returnBounceTime !== null) {
    raw.push({
      label: 'Попадание',
      pct: (ev.returnBounceTime / total) * 100,
      time: ev.returnBounceTime,
      color: '#22c55e',
    });
  } else if (ev.netHitTime !== null) {
    raw.push({
      label: 'Сетка',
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
  if (nextT >= total) {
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
    syncSceneSimulation();
    currentTime.value = 0;
    sceneEngine.setTime(0);
  }
  playRaf = requestAnimationFrame(tickPlayback);
});

onBeforeUnmount(() => {
  cancelAnimationFrame(playRaf);
  sceneEngine?.dispose();
  sceneEngine = null;
});

watch([simResult, fanTrajectories], () => {
  syncSceneSimulation();
});

watch([showFan, showSpinVectors, showNoSpinGhost, mouseMode], () => {
  sceneEngine?.setVisualOptions({
    showFan: showFan.value,
    showSpinVectors: showSpinVectors.value,
    showNoSpinGhost: showNoSpinGhost.value,
    mouseMode: mouseMode.value,
  });
  syncSceneSimulation();
});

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
  currentTime.value = 0;
  isPlaying.value = true;
  if (mode === 'training') {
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
    <!-- Header -->
    <header class="top-bar">
      <div class="brand">
        <div class="brand-dot"></div>
        <div>
          <span class="brand-title">СпинТренажёр 3D</span>
          <span class="brand-sub">Приём подач и вращение в настольном теннисе</span>
        </div>
      </div>

      <div class="top-actions">
        <button
          class="pill-btn"
          :class="{ active: appMode === 'make_spin', 'active-amber': appMode === 'make_spin' }"
          @click="setMode('make_spin')"
        >
          <Disc :size="15" />
          Сделай спин
        </button>
        <button
          class="pill-btn"
          :class="{ active: appMode === 'receive' }"
          @click="setMode('receive')"
        >
          <Sliders :size="15" />
          Приём подачи
        </button>
        <button
          class="pill-btn"
          :class="{ active: appMode === 'training' }"
          @click="setMode('training')"
        >
          <GraduationCap :size="15" />
          Тренировка<span class="hide-mobile"> (угадай подачу)</span>
        </button>

        <div class="divider-v"></div>

        <label v-if="isMakeSpinMode" class="toggle-chip">
          <input type="checkbox" v-model="showNoSpinGhost" />
          <span>Сравнить без спина</span>
        </label>

        <label class="toggle-chip">
          <input type="checkbox" v-model="showSpinVectors" />
          <span>Стрелки вращения</span>
        </label>
      </div>
    </header>

    <!-- Main Workspace -->
    <main class="workspace">
      <!-- Left Control Sidebar (bottom tabbed panel on mobile) -->
      <aside class="sidebar">
        <!-- Mobile-only Sticky Tab Switcher -->
        <div class="mobile-tab-bar" role="tablist">
          <button
            class="mobile-tab-btn"
            :class="{ active: mobileTab === 'controls' }"
            @click="mobileTab = 'controls'"
          >
            {{ isMakeSpinMode ? 'Подача' : 'Ракетка' }}
          </button>
          <button
            class="mobile-tab-btn"
            :class="{ active: mobileTab === 'diagram' }"
            @click="mobileTab = 'diagram'"
          >
            Схема
          </button>
          <button
            class="mobile-tab-btn"
            :class="{ active: mobileTab === 'info' }"
            @click="mobileTab = 'info'"
          >
            Разбор и накладка
          </button>
        </div>

        <!-- Outcome Banner (hidden on mobile controls/diagram tabs since 3D viewport shows compact status pill) -->
        <section
          class="panel outcome-panel"
          :class="[outcomeBadge.cls, { 'mobile-hidden': mobileTab !== 'info' }]"
        >
          <div class="outcome-header">
            <component :is="outcomeBadge.ok ? CheckCircle2 : XCircle" :size="20" />
            <strong>{{ outcomeBadge.label }}</strong>
          </div>
          <p class="outcome-text">{{ simResult.explanation }}</p>
        </section>

        <!-- Racket Sliders: Make the Spin vs Receive -->
        <section v-if="isMakeSpinMode" class="panel" :class="{ 'mobile-hidden': mobileTab !== 'controls' }">
          <div class="panel-head">
            <h3>Ваша подача (угол и мах)</h3>
            <div class="head-btns">
              <div class="fan-axis-switch">
                <button :class="{ active: makeSpin.armSide === 'right' }" @click="makeSpin.armSide = 'right'">
                  Правша
                </button>
                <button :class="{ active: makeSpin.armSide === 'left' }" @click="makeSpin.armSide = 'left'">
                  Левша
                </button>
              </div>
              <button class="mini-btn" @click="selectMakeSpinPreset(selectedMakeSpinId)" title="Сбросить к эталону подачи">
                <RotateCcw :size="13" />
                Эталон
              </button>
            </div>
          </div>

          <div class="slider-group">
            <div class="slider-label">
              <span>Наклон ракетки</span>
              <span class="slider-val">
                {{ makeSpin.pitchDeg > 0 ? `+${makeSpin.pitchDeg}° (откр.)` : makeSpin.pitchDeg < 0 ? `${makeSpin.pitchDeg}° (закр.)` : '0° (вертик.)' }}
              </span>
            </div>
            <input type="range" min="-50" max="55" step="1" v-model.number="makeSpin.pitchDeg" />
          </div>

          <div class="slider-group">
            <div class="slider-label">
              <span>Поворот ракетки</span>
              <span class="slider-val">
                {{ makeSpin.yawDeg > 0 ? `+${makeSpin.yawDeg}° (вправо)` : makeSpin.yawDeg < 0 ? `${makeSpin.yawDeg}° (влево)` : '0° (прямо)' }}
              </span>
            </div>
            <input type="range" min="-45" max="45" step="1" v-model.number="makeSpin.yawDeg" />
          </div>

          <div class="slider-group">
            <div class="slider-label">
              <span>Мах вверх / вниз</span>
              <span class="slider-val">
                {{ makeSpin.swingElevationDeg > 0 ? `+${makeSpin.swingElevationDeg}° (вверх)` : makeSpin.swingElevationDeg < 0 ? `${makeSpin.swingElevationDeg}° (вниз)` : '0° (ровно)' }}
              </span>
            </div>
            <input type="range" min="-60" max="50" step="1" v-model.number="makeSpin.swingElevationDeg" />
          </div>

          <div class="slider-group">
            <div class="slider-label">
              <span>Боковой мах (влево / вправо)</span>
              <span class="slider-val">
                {{ makeSpin.swingAzimuthDeg > 0 ? `+${makeSpin.swingAzimuthDeg}° (вправо)` : makeSpin.swingAzimuthDeg < 0 ? `${makeSpin.swingAzimuthDeg}° (влево)` : '0° (прямо)' }}
              </span>
            </div>
            <input type="range" min="-65" max="65" step="1" v-model.number="makeSpin.swingAzimuthDeg" />
          </div>

          <div class="slider-group">
            <div class="slider-label">
              <span>Скорость маха</span>
              <span class="slider-val">{{ makeSpin.swingSpeed.toFixed(1) }} м/с</span>
            </div>
            <input type="range" min="2.8" max="8.4" step="0.2" v-model.number="makeSpin.swingSpeed" />
          </div>
        </section>

        <section v-else class="panel" :class="{ 'mobile-hidden': mobileTab !== 'controls' }">
          <div class="panel-head">
            <h3>Положение и движение ракетки</h3>
            <div class="head-btns">
              <button class="mini-btn accent" @click="applyOptimalAngles" title="Автоматически выставить оптимальный угол">
                <Sparkles :size="13" />
                Подобрать угол
              </button>
              <button class="mini-btn" @click="resetRacket" title="Сбросить ракетку в 0°">
                <RotateCcw :size="13" />
              </button>
            </div>
          </div>

          <div class="presets-caption">Быстрые заготовки (сразу сбрасываются при изменении ползунков):</div>
          <div class="stroke-presets">
            <button
              class="stroke-btn"
              :class="{ active: activeStrokePreset === 'push' }"
              @click="applyReturnStyle('push')"
            >
              Подрезка (вниз)
            </button>
            <button
              class="stroke-btn"
              :class="{ active: activeStrokePreset === 'block' }"
              @click="applyReturnStyle('block')"
            >
              Блок (ровно)
            </button>
            <button
              class="stroke-btn"
              :class="{ active: activeStrokePreset === 'loop' }"
              @click="applyReturnStyle('loop')"
            >
              Накат / Топспин (вверх)
            </button>
          </div>

          <div class="slider-group">
            <div class="slider-label">
              <span>Наклон (открыть / закрыть)</span>
              <span class="slider-val">
                {{ receiver.pitchDeg > 0 ? `+${receiver.pitchDeg}° (откр.)` : receiver.pitchDeg < 0 ? `${receiver.pitchDeg}° (закр.)` : '0° (вертик.)' }}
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
              <span>Закрыть (-45°)</span>
              <span>0°</span>
              <span>Открыть (+55°)</span>
            </div>
          </div>

          <div class="slider-group">
            <div class="slider-label">
              <span>Поворот (влево / вправо)</span>
              <span class="slider-val">
                {{ receiver.yawDeg > 0 ? `+${receiver.yawDeg}° (вправо)` : receiver.yawDeg < 0 ? `${receiver.yawDeg}° (влево)` : '0° (прямо)' }}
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
              <span>Влево (-45°)</span>
              <span>Прямо</span>
              <span>Вправо (+45°)</span>
            </div>
          </div>

          <div class="slider-group">
            <div class="slider-label">
              <span>Движение вперёд (сила)</span>
              <span class="slider-val">{{ receiver.forwardSpeed.toFixed(1) }} м/с</span>
            </div>
            <input
              type="range"
              min="0"
              max="3.6"
              step="0.1"
              v-model.number="receiver.forwardSpeed"
            />
            <div class="slider-hints">
              <span>Подставка (0)</span>
              <span>Средний</span>
              <span>Активно (3.6)</span>
            </div>
          </div>

          <div class="slider-group">
            <div class="slider-label">
              <span>Мах кистью (подрезка / скрутка)</span>
              <span class="slider-val">
                {{ receiver.verticalBrush > 0 ? `+${receiver.verticalBrush.toFixed(1)} вверх` : receiver.verticalBrush < 0 ? `${receiver.verticalBrush.toFixed(1)} вниз` : '0 (блок)' }}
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
              <span>Подрезка вниз</span>
              <span>Блок</span>
              <span>Топспин вверх</span>
            </div>
          </div>
        </section>

        <!-- 2D Contact Schematic -->
        <section class="panel" :class="{ 'mobile-hidden': mobileTab !== 'diagram' }">
          <div class="panel-head">
            <h3>Схема контакта с мячом</h3>
            <span class="muted-tag">{{ currentSpinRps }} об/с</span>
          </div>
          <ContactDiagram
            v-if="isMakeSpinMode"
            v-model:pitch-deg="makeSpin.pitchDeg"
            v-model:yaw-deg="makeSpin.yawDeg"
            :forward-speed="makeSpinForwardForDiagram"
            :vertical-brush="makeSpinVerticalForDiagram"
            :sim="simResult"
          />
          <ContactDiagram
            v-else
            v-model:pitch-deg="receiver.pitchDeg"
            v-model:yaw-deg="receiver.yawDeg"
            :forward-speed="receiver.forwardSpeed"
            :vertical-brush="receiver.verticalBrush"
            :sim="simResult"
          />
          <div class="mini-legend">
            <span><i class="dot yellow"></i> Угол ракетки</span>
            <span><i class="dot white"></i> Движение руки</span>
            <span><i class="dot red"></i> Увод от спина</span>
          </div>
        </section>

        <!-- Rubber Selector -->
        <section class="panel" :class="{ 'mobile-hidden': mobileTab !== 'info' }">
          <div class="panel-head">
            <h3>Ваша накладка</h3>
          </div>
          <div class="rubber-grid">
            <button
              v-for="r in RUBBER_LIST"
              :key="r.id"
              class="rubber-btn"
              :class="{ active: (isMakeSpinMode ? makeSpin.rubber : receiver.rubber) === r.id }"
              @click="setRubber(r.id)"
            >
              {{ r.shortName }}
            </button>
          </div>
          <p class="rubber-desc">{{ RUBBERS[isMakeSpinMode ? makeSpin.rubber : receiver.rubber].description }}</p>
        </section>

        <!-- Serve Info / Breakdown -->
        <section v-if="isMakeSpinMode" class="panel serve-info" :class="{ 'mobile-hidden': mobileTab !== 'info' }">
          <div class="panel-head">
            <h3>{{ currentMakeSpinPreset.name }}</h3>
          </div>
          <p class="info-line">{{ currentMakeSpinPreset.description }}</p>
          <p class="info-line tip">
            <strong>Движение ракетки:</strong> {{ currentMakeSpinPreset.brushHint }}
          </p>
        </section>
        <section v-else class="panel serve-info" :class="{ 'mobile-hidden': mobileTab !== 'info' }">
          <div class="panel-head">
            <h3>
              {{ trainingMode && !revealServeInfo ? 'Скрытая подача (Тренировка)' : currentServe.name }}
            </h3>
            <button
              v-if="trainingMode"
              class="mini-btn"
              @click="revealServeInfo = !revealServeInfo"
            >
              <component :is="revealServeInfo ? EyeOff : Eye" :size="13" />
              {{ revealServeInfo ? 'Скрыть' : 'Показать разбор' }}
            </button>
          </div>

          <template v-if="!trainingMode || revealServeInfo">
            <p class="info-line">{{ currentServe.description }}</p>
            <p class="info-line">
              <strong>Как читать:</strong> {{ currentServe.howToRead }}
            </p>
            <p class="info-line tip">
              <strong>Совет:</strong> {{ currentServe.returnTip }}
            </p>
          </template>
          <template v-else>
            <p class="info-line">
              Посмотрите на вращение двухцветного мяча и бирюзовые стрелки, выставьте угол ракетки ползунками и проверьте, попадёт ли мяч в стол!
            </p>
          </template>
        </section>
      </aside>

      <!-- Right 3D Stage + Timeline + Serve Strip -->
      <section class="stage-column">
        <!-- 3D Viewport -->
        <div class="viewport-wrapper">
          <div ref="viewportRef" class="viewport-canvas"></div>

          <!-- Top-Left Camera & Mouse Mode Controls -->
          <div class="overlay-top-left">
            <div class="cam-row">
              <div class="cam-bar">
                <Camera :size="14" class="cam-icon" />
                <button :class="{ active: activeCamera === 'receiver' }" @click="setCamera('receiver')">
                  {{ isMakeSpinMode ? 'От подающего' : 'От принимающего' }}
                </button>
                <button v-if="!isMakeSpinMode" :class="{ active: activeCamera === 'opponent' }" @click="setCamera('opponent')">
                  Соперник (подача)
                </button>
                <button :class="{ active: activeCamera === 'contact' }" @click="setCamera('contact')">
                  {{ isMakeSpinMode ? 'Крупно рука и мяч' : 'Крупно контакт' }}
                </button>
                <button :class="{ active: activeCamera === 'side' }" @click="setCamera('side')">
                  Сбоку
                </button>
                <button :class="{ active: activeCamera === 'top' }" @click="setCamera('top')">
                  Сверху
                </button>
              </div>

              <div v-if="!isMakeSpinMode" class="cam-bar mode-bar">
                <span class="mode-label">Мышь:</span>
                <button :class="{ active: mouseMode === 'camera' }" @click="mouseMode = 'camera'">
                  Камера
                </button>
                <button :class="{ active: mouseMode === 'racket', 'active-racket': mouseMode === 'racket' }" @click="mouseMode = 'racket'">
                  Крутить ракетку
                </button>
              </div>
            </div>
            <div class="viewport-hint">
              {{
                mouseMode === 'racket'
                  ? 'Режим ракетки: тяните ЛКМ в любом месте сцены, чтобы наклонять и поворачивать ракетку · Колесо — зум'
                  : 'Режим камеры: ЛКМ — вращать камеру · ПКМ — сдвиг · Колесо — зум'
              }}
            </div>
          </div>

          <!-- Top-Right 3D Legend -->
          <div class="overlay-top-right">
            <div class="legend-item"><i class="dot red"></i> Соперник (красная ракетка)</div>
            <div class="legend-item"><i class="dot cyan"></i> Вы (голубая ракетка)</div>
            <div class="legend-item"><i class="dot green"></i> Траектория подачи</div>
            <div class="legend-item"><i class="dot amber"></i> Ваш приём (в стол)</div>
          </div>

          <!-- Bottom-Left Live Phase Pill -->
          <div class="overlay-bottom-left">
            <span class="phase-pill">{{ currentPhaseLabel }}</span>
            <span class="time-pill">{{ currentTime.toFixed(2) }} с / {{ simResult.totalTime.toFixed(2) }} с</span>
          </div>

          <!-- Mobile-only compact live outcome pill -->
          <div class="overlay-bottom-right" :class="outcomeBadge.cls">
            <component :is="outcomeBadge.ok ? CheckCircle2 : XCircle" :size="14" />
            <span>{{ outcomeBadge.label }}</span>
          </div>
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

        <!-- Serve Presets Strip -->
        <div class="serves-strip">
          <div class="serves-head">
            <span class="serves-title">
              {{
                isMakeSpinMode
                  ? 'Выберите подачу (ваша рука выполнит точное движение и создаст вращение):'
                  : 'Что подаёт соперник (анимация подачи + вращение):'
              }}
            </span>
            <div class="serves-head-actions">
              <button class="random-btn" @click="currentTime = 0; isPlaying = true">
                <RotateCcw :size="13" />
                Повторить подачу
              </button>
              <button v-if="!isMakeSpinMode" class="random-btn" @click="pickRandomServe">
                <Shuffle :size="14" />
                Случайная подача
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
              {{ preset.name }}
            </button>
          </div>
          <div v-else class="serves-list">
            <button
              class="serve-pill mobile-random-pill"
              @click="pickRandomServe"
              title="Случайная подача"
            >
              <Shuffle :size="13" />
              Случайная
            </button>
            <button
              v-for="serve in SERVE_PRESETS"
              :key="serve.id"
              class="serve-pill"
              :class="{ active: selectedServeId === serve.id }"
              @click="selectServe(serve.id)"
            >
              {{ trainingMode && !revealServeInfo && selectedServeId === serve.id ? '??? (Скрыта)' : serve.name }}
            </button>
          </div>
        </div>
      </section>
    </main>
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

.serve-pill.active {
  background: var(--accent-amber);
  border-color: var(--accent-amber);
  color: #0f172a;
  font-weight: 600;
}

.mobile-tab-bar,
.overlay-bottom-right,
.mobile-random-pill {
  display: none;
}

@media (max-width: 900px) {
  .top-bar {
    padding: 5px 8px;
    gap: 5px;
  }

  .brand {
    display: none;
  }

  .divider-v,
  .hide-mobile {
    display: none;
  }

  .top-actions {
    width: 100%;
    gap: 4px;
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .top-actions::-webkit-scrollbar {
    display: none;
  }

  .pill-btn {
    flex: 1 0 auto;
    justify-content: center;
    padding: 5px 8px;
    font-size: 11.5px;
    gap: 4px;
    white-space: nowrap;
  }

  .toggle-chip {
    flex: 0 0 auto;
    font-size: 11px;
    padding: 2px 4px;
    white-space: nowrap;
  }

  .workspace {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }

  .stage-column {
    order: -1;
    flex: 0 0 auto;
    border-bottom: 1px solid var(--border);
  }

  .viewport-wrapper {
    flex: 0 0 auto;
    height: 30dvh;
    min-height: 180px;
    max-height: 290px;
  }

  .overlay-top-left {
    top: 6px;
    left: 6px;
    right: 6px;
  }

  .cam-row {
    flex-wrap: nowrap;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
    gap: 5px;
    pointer-events: auto;
  }

  .cam-row::-webkit-scrollbar {
    display: none;
  }

  .cam-bar {
    flex-shrink: 0;
    padding: 2px 3px;
    gap: 2px;
  }

  .cam-bar button {
    font-size: 10.5px;
    padding: 3px 6px;
    white-space: nowrap;
  }

  .mode-label {
    display: none;
  }

  .viewport-hint,
  .overlay-top-right {
    display: none;
  }

  .overlay-bottom-left {
    bottom: 6px;
    left: 6px;
    gap: 5px;
  }

  .phase-pill,
  .time-pill {
    padding: 2px 7px;
    font-size: 10px;
  }

  .overlay-bottom-right {
    position: absolute;
    bottom: 6px;
    right: 6px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 8px;
    border-radius: 99px;
    font-size: 10.5px;
    font-weight: 600;
    pointer-events: none;
    backdrop-filter: blur(8px);
    border: 1px solid var(--border);
  }

  .overlay-bottom-right.badge-in {
    background: rgba(22, 163, 74, 0.85);
    border-color: rgba(74, 222, 128, 0.7);
    color: #f0fdf4;
  }

  .overlay-bottom-right.badge-out {
    background: rgba(220, 38, 38, 0.85);
    border-color: rgba(248, 113, 113, 0.7);
    color: #fef2f2;
  }

  /* Compact 2-row Timeline */
  .timeline-bar {
    flex-direction: column;
    align-items: stretch;
    gap: 4px;
    padding: 5px 8px 6px;
  }

  .scrubber-wrap {
    order: -1;
    padding-bottom: 10px;
  }

  .timeline-scrubber {
    min-height: 22px !important;
  }

  .markers-track {
    height: 10px;
  }

  .marker-chip {
    font-size: 9px;
  }

  .timeline-controls {
    justify-content: space-between;
    gap: 5px;
  }

  .play-btn {
    width: 30px;
    height: 30px;
    flex-shrink: 0;
  }

  .icon-btn {
    width: 28px;
    height: 28px;
    flex-shrink: 0;
  }

  .speed-group {
    flex: 1;
    display: flex;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .speed-group::-webkit-scrollbar {
    display: none;
  }

  .speed-btn {
    flex: 1 0 auto;
    padding: 4px 6px;
    font-size: 10.5px;
  }

  /* Compact 1-row horizontal swipeable serves strip */
  .serves-strip {
    padding: 5px 8px 6px;
  }

  .serves-head {
    display: none;
  }

  .mobile-random-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    border-color: rgba(56, 189, 248, 0.4);
    background: rgba(56, 189, 248, 0.12);
    color: #bae6fd;
  }

  .serves-list {
    flex-wrap: nowrap;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
    gap: 5px;
  }

  .serves-list::-webkit-scrollbar {
    display: none;
  }

  .serve-pill {
    flex: 0 0 auto;
    padding: 5px 10px;
    font-size: 11.5px;
    white-space: nowrap;
  }

  /* Bottom scrollable tabbed sidebar — now gets ~45-50% of screen height */
  .sidebar {
    flex: 1;
    min-height: 0;
    border-right: none;
    border-top: none;
    padding: 6px 8px calc(16px + env(safe-area-inset-bottom, 0px));
    gap: 6px;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
  }

  .mobile-tab-bar {
    position: sticky;
    top: -6px;
    z-index: 10;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 4px;
    padding: 3px;
    margin: -2px 0 2px;
    background: rgba(15, 22, 36, 0.96);
    backdrop-filter: blur(8px);
    border: 1px solid var(--border);
    border-radius: 9px;
  }

  .mobile-tab-btn {
    border: none;
    background: transparent;
    color: var(--text-muted);
    font-size: 11.5px;
    font-weight: 500;
    padding: 6px 4px;
    border-radius: 6px;
    white-space: nowrap;
    transition: all 0.14s;
  }

  .mobile-tab-btn.active {
    background: rgba(56, 189, 248, 0.2);
    color: #e0f2fe;
    font-weight: 600;
  }

  .mobile-hidden {
    display: none !important;
  }

  .outcome-panel {
    min-height: auto;
    padding: 9px 11px;
  }

  .outcome-header {
    font-size: 13px;
  }

  .outcome-text {
    font-size: 12px;
  }

  .panel {
    padding: 9px 10px;
  }

  .panel-head {
    margin-bottom: 7px;
  }

  .slider-group {
    margin-bottom: 8px;
  }

  .stroke-presets {
    margin-bottom: 8px;
  }

  .stroke-btn {
    font-size: 11px;
    padding: 6px 4px;
  }

  .rubber-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 520px) {
  .time-pill {
    display: none;
  }

  .marker-label {
    display: none;
  }

  .marker-dot {
    width: 7px;
    height: 7px;
  }
}
</style>
