<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  Play,
  Pause,
  RotateCcw,
  Sparkles,
  Shuffle,
  Sliders,
  Disc,
  BookOpen,
  Compass,
  CheckCircle2,
  XCircle,
  Eye,
  EyeOff,
} from 'lucide-vue-next';
import ContactDiagram from './ContactDiagram.vue';
import SeoGuidePanel from './SeoGuidePanel.vue';
import { MAKE_SPIN_PRESETS } from '../physics/makeSpin';
import { RUBBER_LIST, RUBBERS, SERVE_PRESETS } from '../physics/serves';
import type {
  AppMode,
  MakeSpinConfig,
  MakeSpinPreset,
  ReceiverConfig,
  RubberType,
  ServePreset,
  SimulationResult,
} from '../physics/types';
import {
  EN_RUBBERS,
  EN_SERVES,
  RU_SPIN_TAGS,
  UI_TEXT,
  type Lang,
  type SkillLevel,
} from '../i18n/translations';

export type MobileNavTab = 'serves' | 'racket' | 'diagram' | 'info';

const props = defineProps<{
  lang: Lang;
  skillLevel: SkillLevel;
  appMode: AppMode;
  selectedServeId: string;
  selectedMakeSpinId: string;
  currentServe: ServePreset;
  currentMakeSpinPreset: MakeSpinPreset;
  receiver: ReceiverConfig;
  makeSpin: MakeSpinConfig;
  simResult: SimulationResult;
  currentTime: number;
  isPlaying: boolean;
  playbackSpeed: number;
  speedOptions: { label: string; value: number }[];
  revealServeInfo: boolean;
  showSpinVectors: boolean;
  showNoSpinGhost: boolean;
  currentSpinRps: number;
  makeSpinForwardForDiagram: number;
  makeSpinVerticalForDiagram: number;
  activeStrokePreset: 'push' | 'block' | 'loop' | null;
  outcomeBadge: { label: string; cls: string; ok: boolean };
  quizChecked: boolean;
  quizScore: number;
  quizTotal: number;
  quizStreak: number;
  quizBestStreak: number;
}>();

const emit = defineEmits<{
  'update:skillLevel': [val: SkillLevel];
  'update:revealServeInfo': [val: boolean];
  'update:showSpinVectors': [val: boolean];
  'update:showNoSpinGhost': [val: boolean];
  'update:playbackSpeed': [val: number];
  setMode: [mode: AppMode];
  selectServe: [id: string];
  selectMakeSpinPreset: [id: string];
  pickRandomServe: [];
  applyOptimalAngles: [];
  applyReturnStyle: [style: 'push' | 'block' | 'loop'];
  resetRacket: [];
  setRubber: [id: RubberType];
  togglePlay: [];
  jumpToTime: [t: number];
  scrub: [t: number];
  submitQuiz: [];
  nextQuiz: [];
}>();

const activeTab = ref<MobileNavTab>('racket');
const t = computed(() => UI_TEXT[props.lang]);
const isMakeSpinMode = computed(() => props.appMode === 'make_spin');
const trainingMode = computed(() => props.appMode === 'training');

watch(
  () => props.appMode,
  (mode) => {
    if (mode === 'training') {
      activeTab.value = 'racket';
    }
  }
);

function serveDisplayName(id: string, ruName: string): string {
  if (props.lang === 'en') return EN_SERVES[id]?.shortName ?? ruName;
  return RU_SPIN_TAGS[id]?.shortName ?? ruName;
}

function serveSpinTag(id: string): string {
  if (props.lang === 'en') return EN_SERVES[id]?.spinTag ?? '';
  return RU_SPIN_TAGS[id]?.spinTag ?? '';
}

function currentServeInfo() {
  const s = props.currentServe;
  if (props.lang === 'en' && EN_SERVES[s.id]) {
    return EN_SERVES[s.id];
  }
  return {
    name: s.name,
    description: s.description,
    howToRead: s.howToRead,
    returnTip: s.returnTip,
    brushHint: '',
  };
}

function currentMakeSpinInfo() {
  const p = props.currentMakeSpinPreset;
  if (props.lang === 'en' && EN_SERVES[p.id]) {
    return EN_SERVES[p.id];
  }
  return {
    name: p.name,
    description: p.description,
    brushHint: p.brushHint,
  };
}

function rubberShortName(id: RubberType): string {
  return props.lang === 'en' ? EN_RUBBERS[id].shortName : RUBBERS[id].shortName;
}

function rubberDesc(id: RubberType): string {
  return props.lang === 'en' ? EN_RUBBERS[id].description : RUBBERS[id].description;
}

const currentSpeedLabel = computed(
  () => props.speedOptions.find((s) => s.value === props.playbackSpeed)?.label ?? '1/4x'
);

function cycleSpeed() {
  const idx = props.speedOptions.findIndex((s) => s.value === props.playbackSpeed);
  const next = props.speedOptions[(idx + 1) % props.speedOptions.length];
  emit('update:playbackSpeed', next.value);
}

function onScrub(e: Event) {
  emit('scrub', parseFloat((e.target as HTMLInputElement).value));
}
</script>

<template>
  <div class="m-dock">
    <!-- Thin CapCut-style Playback Strip -->
    <div class="m-player">
      <button class="m-play-btn" @click="emit('togglePlay')" :aria-label="isPlaying ? 'Pause' : 'Play'">
        <component :is="isPlaying ? Pause : Play" :size="16" />
      </button>
      <button class="m-icon-btn" @click="emit('jumpToTime', 0)" aria-label="Restart">
        <RotateCcw :size="14" />
      </button>
      <input
        type="range"
        class="m-scrubber"
        min="0"
        :max="simResult.totalTime || 1"
        step="0.002"
        :value="currentTime"
        @input="onScrub"
      />
      <button class="m-speed-pill" @click="cycleSpeed" title="Speed">
        {{ currentSpeedLabel }}
      </button>
    </div>

    <!-- Active Tab Drawer Content -->
    <div class="m-drawer">
      <!-- TAB 1: SERVES & MODES -->
      <div v-if="activeTab === 'serves'" class="m-section">
        <div class="m-mode-seg">
          <button
            :class="{ active: appMode === 'receive' }"
            @click="emit('setMode', 'receive')"
          >
            {{ t.modeReceive }}
          </button>
          <button
            :class="{ active: appMode === 'make_spin', 'active-amber': appMode === 'make_spin' }"
            @click="emit('setMode', 'make_spin')"
          >
            {{ t.modeMakeSpin }}
          </button>
          <button
            :class="{ active: appMode === 'training' }"
            @click="emit('setMode', 'training')"
          >
            {{ t.modeTraining }}
          </button>
        </div>

        <!-- Quiz mode: hide serve carousel completely so there are zero spoilers -->
        <div v-if="trainingMode" class="m-quiz-box">
          <div class="m-quiz-stats">
            <span>{{ t.quizScore }}: <strong>{{ quizScore }}/{{ quizTotal }}</strong></span>
            <span>{{ t.quizStreak }}: <strong>{{ quizStreak }}</strong> ({{ t.quizBest }}: {{ quizBestStreak }})</span>
          </div>
          <p v-if="!quizChecked" class="m-info-p">{{ t.quizWaitingText }}</p>
          <p v-else class="m-info-p tip"><strong>🏓 {{ currentServeInfo().name }}</strong></p>
          <button v-if="!quizChecked" class="m-quiz-cta" @click="activeTab = 'racket'">
            {{ t.quizGoRacket }}
          </button>
          <button v-else class="m-quiz-cta next" @click="emit('nextQuiz'); activeTab = 'racket'">
            {{ t.quizNextBtn }}
          </button>
        </div>

        <!-- Horizontal Serve Cards Carousel -->
        <div v-else-if="isMakeSpinMode" class="m-carousel">
          <button
            v-for="preset in MAKE_SPIN_PRESETS"
            :key="preset.id"
            class="m-serve-card"
            :class="{ active: selectedMakeSpinId === preset.id }"
            @click="emit('selectMakeSpinPreset', preset.id)"
          >
            <span class="m-card-tag">{{ serveSpinTag(preset.id) }}</span>
            <span class="m-card-name">{{ serveDisplayName(preset.id, preset.name) }}</span>
          </button>
        </div>
        <div v-else class="m-carousel">
          <button class="m-serve-card random-card" @click="emit('pickRandomServe')">
            <Shuffle :size="15" />
            <span class="m-card-name">{{ t.randomServe }}</span>
          </button>
          <button
            v-for="serve in SERVE_PRESETS"
            :key="serve.id"
            class="m-serve-card"
            :class="{ active: selectedServeId === serve.id }"
            @click="emit('selectServe', serve.id)"
          >
            <span class="m-card-tag">{{ serveSpinTag(serve.id) }}</span>
            <span class="m-card-name">
              {{ trainingMode && !revealServeInfo && selectedServeId === serve.id ? t.hiddenPill : serveDisplayName(serve.id, serve.name) }}
            </span>
          </button>
        </div>

        <div class="m-quick-toggles">
          <label class="m-toggle">
            <input
              type="checkbox"
              :checked="showSpinVectors"
              @change="emit('update:showSpinVectors', ($event.target as HTMLInputElement).checked)"
            />
            <span>{{ t.spinVectors }}</span>
          </label>
          <label v-if="isMakeSpinMode" class="m-toggle">
            <input
              type="checkbox"
              :checked="showNoSpinGhost"
              @change="emit('update:showNoSpinGhost', ($event.target as HTMLInputElement).checked)"
            />
            <span>{{ t.compareNoSpin }}</span>
          </label>
        </div>
      </div>

      <!-- TAB 2: RACKET CONTROLS -->
      <div v-else-if="activeTab === 'racket'" class="m-section">
        <div class="m-row-head">
          <div class="m-level-seg">
            <button
              :class="{ active: skillLevel === 'beginner' }"
              @click="emit('update:skillLevel', 'beginner')"
            >
              {{ t.levelBeginner }}
            </button>
            <button
              :class="{ active: skillLevel === 'expert' }"
              @click="emit('update:skillLevel', 'expert')"
            >
              {{ t.levelExpert }}
            </button>
          </div>

          <div class="m-head-actions">
            <template v-if="isMakeSpinMode">
              <div class="m-level-seg">
                <button :class="{ active: makeSpin.armSide === 'right' }" @click="makeSpin.armSide = 'right'">
                  {{ t.rightHand }}
                </button>
                <button :class="{ active: makeSpin.armSide === 'left' }" @click="makeSpin.armSide = 'left'">
                  {{ t.leftHand }}
                </button>
              </div>
              <button class="m-chip-btn" @click="emit('selectMakeSpinPreset', selectedMakeSpinId)">
                <RotateCcw :size="12" />
              </button>
            </template>
            <template v-else>
              <button v-if="!trainingMode || quizChecked" class="m-chip-btn accent" @click="emit('applyOptimalAngles')">
                <Sparkles :size="12" />
                {{ t.autoAngle }}
              </button>
              <button class="m-chip-btn" @click="emit('resetRacket')">
                <RotateCcw :size="12" />
              </button>
            </template>
          </div>
        </div>

        <!-- Inline Quiz CTA right inside Racket tab so mobile users can adjust angle & submit immediately -->
        <div v-if="trainingMode" class="m-quiz-inline">
          <span class="m-quiz-mini-stat">
            {{ t.quizScore }}: <strong>{{ quizScore }}/{{ quizTotal }}</strong> · 🔥 {{ quizStreak }}
          </span>
          <button v-if="!quizChecked" class="m-quiz-cta compact" @click="emit('submitQuiz')">
            🏓 {{ t.quizCheckBtn }}
          </button>
          <button v-else class="m-quiz-cta compact next" @click="emit('nextQuiz')">
            {{ t.quizNextBtn }}
          </button>
        </div>

        <!-- Make-Spin Sliders -->
        <template v-if="isMakeSpinMode">
          <div class="m-slider">
            <div class="m-slider-lbl">
              <span>{{ t.pitchShort }}</span>
              <strong>{{ makeSpin.pitchDeg > 0 ? `+${makeSpin.pitchDeg}°` : `${makeSpin.pitchDeg}°` }}</strong>
            </div>
            <input type="range" min="-50" max="55" step="1" v-model.number="makeSpin.pitchDeg" />
          </div>
          <div class="m-slider">
            <div class="m-slider-lbl">
              <span>{{ t.yawShort }}</span>
              <strong>{{ makeSpin.yawDeg > 0 ? `+${makeSpin.yawDeg}°` : `${makeSpin.yawDeg}°` }}</strong>
            </div>
            <input type="range" min="-45" max="45" step="1" v-model.number="makeSpin.yawDeg" />
          </div>
          <template v-if="skillLevel === 'expert'">
            <div class="m-slider">
              <div class="m-slider-lbl">
                <span>{{ t.swingElevLabel }}</span>
                <strong>{{ makeSpin.swingElevationDeg }}°</strong>
              </div>
              <input type="range" min="-60" max="50" step="1" v-model.number="makeSpin.swingElevationDeg" />
            </div>
            <div class="m-slider">
              <div class="m-slider-lbl">
                <span>{{ t.swingAzimLabel }}</span>
                <strong>{{ makeSpin.swingAzimuthDeg }}°</strong>
              </div>
              <input type="range" min="-65" max="65" step="1" v-model.number="makeSpin.swingAzimuthDeg" />
            </div>
            <div class="m-slider">
              <div class="m-slider-lbl">
                <span>{{ t.swingSpeedLabel }}</span>
                <strong>{{ makeSpin.swingSpeed.toFixed(1) }} {{ t.msUnit }}</strong>
              </div>
              <input type="range" min="2.8" max="8.4" step="0.2" v-model.number="makeSpin.swingSpeed" />
            </div>
          </template>
        </template>

        <!-- Receive Sliders -->
        <template v-else>
          <div class="m-presets">
            <button
              class="m-preset-btn"
              :class="{ active: activeStrokePreset === 'push' }"
              @click="emit('applyReturnStyle', 'push')"
            >
              {{ t.presetPush }}
            </button>
            <button
              class="m-preset-btn"
              :class="{ active: activeStrokePreset === 'block' }"
              @click="emit('applyReturnStyle', 'block')"
            >
              {{ t.presetBlock }}
            </button>
            <button
              class="m-preset-btn"
              :class="{ active: activeStrokePreset === 'loop' }"
              @click="emit('applyReturnStyle', 'loop')"
            >
              {{ t.presetLoop }}
            </button>
          </div>

          <div class="m-slider">
            <div class="m-slider-lbl">
              <span>{{ t.pitchLabel }}</span>
              <strong>
                {{ receiver.pitchDeg > 0 ? `+${receiver.pitchDeg}° (${t.openAbbr})` : receiver.pitchDeg < 0 ? `${receiver.pitchDeg}° (${t.closeAbbr})` : `0° (${t.vertAbbr})` }}
              </strong>
            </div>
            <input type="range" min="-45" max="55" step="1" v-model.number="receiver.pitchDeg" />
          </div>

          <div class="m-slider">
            <div class="m-slider-lbl">
              <span>{{ t.yawLabel }}</span>
              <strong>
                {{ receiver.yawDeg > 0 ? `+${receiver.yawDeg}° (${t.rightAbbr})` : receiver.yawDeg < 0 ? `${receiver.yawDeg}° (${t.leftAbbr})` : `0° (${t.straightAbbr})` }}
              </strong>
            </div>
            <input type="range" min="-45" max="45" step="1" v-model.number="receiver.yawDeg" />
          </div>

          <template v-if="skillLevel === 'expert'">
            <div class="m-slider">
              <div class="m-slider-lbl">
                <span>{{ t.forwardSpeedLabel }}</span>
                <strong>{{ receiver.forwardSpeed.toFixed(1) }} {{ t.msUnit }}</strong>
              </div>
              <input type="range" min="0" max="3.6" step="0.1" v-model.number="receiver.forwardSpeed" />
            </div>
            <div class="m-slider">
              <div class="m-slider-lbl">
                <span>{{ t.verticalBrushLabel }}</span>
                <strong>
                  {{ receiver.verticalBrush > 0 ? `+${receiver.verticalBrush.toFixed(1)} ${t.upAbbr}` : receiver.verticalBrush < 0 ? `${receiver.verticalBrush.toFixed(1)} ${t.downAbbr}` : `0 (${t.blockAbbr})` }}
                </strong>
              </div>
              <input type="range" min="-2.4" max="2.4" step="0.1" v-model.number="receiver.verticalBrush" />
            </div>
          </template>
          <p v-else class="m-beginner-note">{{ t.beginnerNote }}</p>
        </template>
      </div>

      <!-- TAB 3: 2D CONTACT DIAGRAM -->
      <div v-else-if="activeTab === 'diagram'" class="m-section">
        <div class="m-row-head">
          <strong class="m-sec-title">{{ t.diagramTitle }}</strong>
          <span class="m-rps-tag">{{ currentSpinRps }} {{ t.rpsUnit }}</span>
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
      </div>

      <!-- TAB 4: GUIDE, EXPLANATION & RUBBER -->
      <div v-else class="m-section m-info-stack">
        <div v-if="trainingMode && !quizChecked" class="m-outcome-card badge-quiz">
          <div class="m-outcome-head">
            <strong>🎯 {{ t.quizWaitingTitle }}</strong>
          </div>
          <p>{{ t.quizWaitingText }}</p>
        </div>
        <div v-else class="m-outcome-card" :class="outcomeBadge.cls">
          <div class="m-outcome-head">
            <component :is="outcomeBadge.ok ? CheckCircle2 : XCircle" :size="16" />
            <strong>{{ outcomeBadge.label }}</strong>
          </div>
          <p>{{ simResult.explanation }}</p>
        </div>

        <div class="m-card-box">
          <div class="m-row-head">
            <strong class="m-sec-title">
              {{
                isMakeSpinMode
                  ? currentMakeSpinInfo().name
                  : trainingMode && !revealServeInfo
                    ? t.hiddenServeTitle
                    : currentServeInfo().name
              }}
            </strong>
            <button
              v-if="trainingMode && !isMakeSpinMode"
              class="m-chip-btn"
              @click="emit('update:revealServeInfo', !revealServeInfo)"
            >
              <component :is="revealServeInfo ? EyeOff : Eye" :size="12" />
              {{ revealServeInfo ? t.hideBreakdown : t.showBreakdown }}
            </button>
          </div>
          <template v-if="isMakeSpinMode">
            <p class="m-info-p">{{ currentMakeSpinInfo().description }}</p>
            <p class="m-info-p tip"><strong>{{ t.brushLabel }}</strong> {{ currentMakeSpinInfo().brushHint }}</p>
          </template>
          <template v-else-if="!trainingMode || revealServeInfo">
            <p class="m-info-p">{{ currentServeInfo().description }}</p>
            <p class="m-info-p"><strong>{{ t.howToRead }}</strong> {{ currentServeInfo().howToRead }}</p>
            <p class="m-info-p tip"><strong>{{ t.tipLabel }}</strong> {{ currentServeInfo().returnTip }}</p>
          </template>
          <p v-else class="m-info-p">{{ t.trainingPrompt }}</p>
        </div>

        <div class="m-card-box">
          <strong class="m-sec-title" style="display:block;margin-bottom:6px">{{ t.rubberTitle }}</strong>
          <div class="m-rubber-grid">
            <button
              v-for="r in RUBBER_LIST"
              :key="r.id"
              class="m-rubber-btn"
              :class="{ active: (isMakeSpinMode ? makeSpin.rubber : receiver.rubber) === r.id }"
              @click="emit('setRubber', r.id)"
            >
              {{ rubberShortName(r.id) }}
            </button>
          </div>
          <p class="m-info-p muted">{{ rubberDesc(isMakeSpinMode ? makeSpin.rubber : receiver.rubber) }}</p>
        </div>

        <SeoGuidePanel
          :lang="lang"
          :serve-id="isMakeSpinMode ? selectedMakeSpinId : selectedServeId"
          :rubber="isMakeSpinMode ? makeSpin.rubber : receiver.rubber"
        />
      </div>
    </div>

    <!-- Native Bottom Navigation Bar -->
    <nav class="m-nav" role="tablist">
      <button class="m-nav-btn" :class="{ active: activeTab === 'serves' }" @click="activeTab = 'serves'">
        <Disc :size="18" />
        <span>{{ t.tabServes }}</span>
      </button>
      <button class="m-nav-btn" :class="{ active: activeTab === 'racket' }" @click="activeTab = 'racket'">
        <Sliders :size="18" />
        <span>{{ t.tabRacket }}</span>
      </button>
      <button class="m-nav-btn" :class="{ active: activeTab === 'diagram' }" @click="activeTab = 'diagram'">
        <Compass :size="18" />
        <span>{{ t.tabDiagram }}</span>
      </button>
      <button class="m-nav-btn" :class="{ active: activeTab === 'info' }" @click="activeTab = 'info'">
        <BookOpen :size="18" />
        <span>{{ t.tabInfo }}</span>
      </button>
    </nav>
  </div>
</template>

<style scoped>
.m-dock {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  background: var(--bg-panel);
  border-top: 1px solid var(--border);
}

/* Thin Playback Bar */
.m-player {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  background: #0c1220;
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
}

.m-play-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: none;
  background: var(--accent-amber);
  color: #0f172a;
  flex-shrink: 0;
}

.m-icon-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-card);
  color: var(--text-muted);
  flex-shrink: 0;
}

.m-scrubber {
  flex: 1;
  accent-color: var(--accent-amber);
  margin: 0;
}

.m-speed-pill {
  padding: 4px 8px;
  border-radius: 7px;
  border: 1px solid rgba(245, 158, 11, 0.45);
  background: rgba(245, 158, 11, 0.16);
  color: #fde68a;
  font-size: 11.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

/* Scrollable Active Drawer */
.m-drawer {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  padding: 10px 12px;
}

.m-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.m-mode-seg {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
  padding: 3px;
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: 10px;
}

.m-mode-seg button {
  border: none;
  background: transparent;
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 500;
  padding: 7px 4px;
  border-radius: 7px;
  white-space: nowrap;
}

.m-mode-seg button.active {
  background: rgba(56, 189, 248, 0.22);
  color: #e0f2fe;
  font-weight: 600;
}

.m-mode-seg button.active-amber {
  background: rgba(245, 158, 11, 0.24);
  color: #fef3c7;
}

/* Serve Carousel Cards */
.m-carousel {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  padding-bottom: 2px;
}

.m-carousel::-webkit-scrollbar {
  display: none;
}

.m-serve-card {
  flex: 0 0 auto;
  min-width: 112px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: space-between;
  gap: 6px;
  padding: 10px 11px;
  border-radius: 11px;
  border: 1px solid var(--border);
  background: var(--bg-card);
  color: #e2e8f0;
  text-align: left;
}

.m-serve-card.active {
  background: rgba(245, 158, 11, 0.2);
  border-color: var(--accent-amber);
  color: #fff;
}

.m-serve-card.random-card {
  min-width: 92px;
  align-items: center;
  justify-content: center;
  border-color: rgba(56, 189, 248, 0.4);
  background: rgba(56, 189, 248, 0.12);
  color: #bae6fd;
}

.m-card-tag {
  font-size: 10px;
  font-weight: 600;
  color: #2dd4bf;
  background: rgba(45, 212, 191, 0.12);
  padding: 2px 6px;
  border-radius: 99px;
}

.m-serve-card.active .m-card-tag {
  background: rgba(245, 158, 11, 0.3);
  color: #fef3c7;
}

.m-card-name {
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.25;
}

.m-quick-toggles {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}

.m-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-muted);
}

/* Racket Controls */
.m-row-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.m-head-actions {
  display: flex;
  align-items: center;
  gap: 5px;
}

.m-level-seg {
  display: inline-flex;
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 2px;
}

.m-level-seg button {
  border: none;
  background: transparent;
  color: var(--text-muted);
  font-size: 11px;
  padding: 4px 8px;
  border-radius: 6px;
}

.m-level-seg button.active {
  background: rgba(56, 189, 248, 0.2);
  color: #e0f2fe;
  font-weight: 600;
}

.m-chip-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 9px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-card);
  color: var(--text-muted);
  font-size: 11.5px;
  white-space: nowrap;
}

.m-chip-btn.accent {
  background: rgba(245, 158, 11, 0.18);
  border-color: rgba(245, 158, 11, 0.5);
  color: #fde68a;
  font-weight: 600;
}

.m-presets {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}

.m-preset-btn {
  padding: 7px 4px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-card);
  color: var(--text-muted);
  font-size: 11.5px;
  font-weight: 500;
  white-space: nowrap;
}

.m-preset-btn.active {
  background: rgba(56, 189, 248, 0.2);
  border-color: var(--accent);
  color: #e0f2fe;
}

.m-slider {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.m-slider-lbl {
  display: flex;
  justify-content: space-between;
  font-size: 12.5px;
  color: #cbd5e1;
}

.m-slider-lbl strong {
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}

.m-slider input[type='range'] {
  width: 100%;
  margin: 0;
}

.m-beginner-note {
  margin: 2px 0 0;
  font-size: 11.5px;
  color: #94a3b8;
  line-height: 1.4;
}

/* Diagram & Info */
.m-sec-title {
  font-size: 13px;
  color: #f1f5f9;
}

.m-rps-tag {
  font-size: 11px;
  color: #2dd4bf;
  background: rgba(45, 212, 191, 0.14);
  padding: 2px 8px;
  border-radius: 99px;
}

.m-info-stack {
  gap: 8px;
}

.m-outcome-card {
  padding: 9px 11px;
  border-radius: 10px;
  border: 1px solid var(--border);
}

.m-outcome-card.badge-in {
  background: rgba(22, 163, 74, 0.15);
  border-color: rgba(34, 197, 94, 0.45);
}

.m-outcome-card.badge-out {
  background: rgba(239, 68, 68, 0.13);
  border-color: rgba(239, 68, 68, 0.42);
}

.m-outcome-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  margin-bottom: 3px;
}

.m-outcome-card.badge-in .m-outcome-head {
  color: #4ade80;
}

.m-outcome-card.badge-out .m-outcome-head {
  color: #f87171;
}

.m-outcome-card p {
  margin: 0;
  font-size: 12px;
  line-height: 1.4;
  color: #cbd5e1;
}

.m-card-box {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 9px 11px;
}

.m-info-p {
  margin: 4px 0 0;
  font-size: 12px;
  line-height: 1.45;
  color: #cbd5e1;
}

.m-info-p.tip {
  color: #fde68a;
}

.m-info-p.muted {
  color: var(--text-muted);
  font-size: 11.5px;
}

.m-rubber-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 5px;
  margin-bottom: 6px;
}

.m-rubber-btn {
  padding: 7px 6px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: rgba(15, 23, 42, 0.65);
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 500;
}

.m-rubber-btn.active {
  background: rgba(56, 189, 248, 0.2);
  border-color: var(--accent);
  color: #e0f2fe;
}

/* Native Bottom Navigation Bar */
.m-nav {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  background: #0b1120;
  border-top: 1px solid var(--border);
  padding: 4px 4px calc(5px + env(safe-area-inset-bottom, 0px));
  flex-shrink: 0;
}

.m-nav-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 5px 4px;
  border: none;
  background: transparent;
  color: #64748b;
  font-size: 10.5px;
  font-weight: 500;
  border-radius: 8px;
}

.m-nav-btn.active {
  color: var(--accent);
  background: rgba(56, 189, 248, 0.1);
}

.m-quiz-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 11px;
  border-radius: 11px;
  background: var(--bg-card);
  border: 1px solid rgba(56, 189, 248, 0.3);
}

.m-quiz-stats {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--text-muted);
}

.m-quiz-stats strong {
  color: #fde68a;
}

.m-quiz-inline {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 9px;
  background: rgba(56, 189, 248, 0.1);
  border: 1px solid rgba(56, 189, 248, 0.32);
}

.m-quiz-mini-stat {
  font-size: 12px;
  color: #cbd5e1;
}

.m-quiz-cta {
  padding: 9px 14px;
  border-radius: 9px;
  border: none;
  background: var(--accent-amber);
  color: #0f172a;
  font-size: 13px;
  font-weight: 700;
}

.m-quiz-cta.compact {
  padding: 6px 11px;
  font-size: 12px;
}

.m-quiz-cta.next {
  background: #38bdf8;
}

.m-outcome-card.badge-quiz {
  background: rgba(56, 189, 248, 0.12);
  border-color: rgba(56, 189, 248, 0.4);
}
</style>
