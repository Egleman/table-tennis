<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { X, HelpCircle, ChevronRight } from 'lucide-vue-next';
import { UI_TEXT, type Lang } from '../i18n/translations';
import type { AppMode } from '../physics/types';

const props = defineProps<{
  lang: Lang;
  appMode: AppMode;
  forceWelcomeOpen: boolean;
}>();

const emit = defineEmits<{
  'update:forceWelcomeOpen': [val: boolean];
}>();

const KEY_WELCOME = 'ttspin3d_seen_welcome_v1';
const KEY_QUIZ = 'ttspin3d_seen_quiz_v1';
const KEY_MAKE = 'ttspin3d_seen_makespin_v1';

const t = computed(() => UI_TEXT[props.lang]);
const isMobile = ref(false);
const welcomeOpen = ref(false);
const stepIdx = ref(0);
const modeTip = ref<'training' | 'make_spin' | null>(null);

let mq: MediaQueryList | null = null;
function updateMedia() {
  isMobile.value = mq ? mq.matches : window.innerWidth <= 900;
}

function readSeen(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function markSeen(key: string) {
  try {
    localStorage.setItem(key, '1');
  } catch {
    // ignore storage errors
  }
}

onMounted(() => {
  mq = window.matchMedia('(max-width: 900px)');
  updateMedia();
  mq.addEventListener('change', updateMedia);

  if (!readSeen(KEY_WELCOME)) {
    welcomeOpen.value = true;
    stepIdx.value = 0;
  }
});

onBeforeUnmount(() => {
  mq?.removeEventListener('change', updateMedia);
});

watch(
  () => props.forceWelcomeOpen,
  (val) => {
    if (val) {
      stepIdx.value = 0;
      welcomeOpen.value = true;
    }
  }
);

watch(
  () => props.appMode,
  (mode) => {
    if (welcomeOpen.value) return;
    if (mode === 'training' && !readSeen(KEY_QUIZ)) {
      modeTip.value = 'training';
    } else if (mode === 'make_spin' && !readSeen(KEY_MAKE)) {
      modeTip.value = 'make_spin';
    } else {
      modeTip.value = null;
    }
  }
);

const steps = computed(() =>
  isMobile.value
    ? [
        { title: t.value.tourWelcomeMobile1Title, body: t.value.tourWelcomeMobile1Body },
        { title: t.value.tourWelcomeMobile2Title, body: t.value.tourWelcomeMobile2Body },
        { title: t.value.tourWelcomeMobile3Title, body: t.value.tourWelcomeMobile3Body },
      ]
    : [
        { title: t.value.tourWelcomeDesktop1Title, body: t.value.tourWelcomeDesktop1Body },
        { title: t.value.tourWelcomeDesktop2Title, body: t.value.tourWelcomeDesktop2Body },
        { title: t.value.tourWelcomeDesktop3Title, body: t.value.tourWelcomeDesktop3Body },
      ]
);

const modeTipText = computed(() => {
  if (modeTip.value === 'training') {
    return isMobile.value ? t.value.tipQuizMobile : t.value.tipQuizDesktop;
  }
  if (modeTip.value === 'make_spin') {
    return isMobile.value ? t.value.tipMakeSpinMobile : t.value.tipMakeSpinDesktop;
  }
  return '';
});

function closeWelcome() {
  welcomeOpen.value = false;
  markSeen(KEY_WELCOME);
  emit('update:forceWelcomeOpen', false);
  // If user is already in training/make_spin when finishing welcome, show mode tip if unseen
  if (props.appMode === 'training' && !readSeen(KEY_QUIZ)) {
    modeTip.value = 'training';
  } else if (props.appMode === 'make_spin' && !readSeen(KEY_MAKE)) {
    modeTip.value = 'make_spin';
  }
}

function nextStep() {
  if (stepIdx.value < steps.value.length - 1) {
    stepIdx.value += 1;
  } else {
    closeWelcome();
  }
}

function dismissModeTip() {
  if (modeTip.value === 'training') markSeen(KEY_QUIZ);
  if (modeTip.value === 'make_spin') markSeen(KEY_MAKE);
  modeTip.value = null;
}
</script>

<template>
  <!-- First-visit compact 3-step guide (adapts to Desktop vs Mobile Touch) -->
  <Teleport to="body">
    <div v-if="welcomeOpen" class="tour-backdrop" @click.self="closeWelcome">
      <div class="tour-card" role="dialog" aria-modal="true">
        <div class="tour-head">
          <span class="tour-badge">
            <HelpCircle :size="15" />
            {{ stepIdx + 1 }} / {{ steps.length }}
          </span>
          <button class="tour-close" @click="closeWelcome" :aria-label="t.close">
            <X :size="16" />
          </button>
        </div>

        <h3 class="tour-title">{{ steps[stepIdx].title }}</h3>
        <p class="tour-body">{{ steps[stepIdx].body }}</p>

        <div class="tour-dots">
          <button
            v-for="(_, idx) in steps"
            :key="idx"
            class="tour-dot"
            :class="{ active: idx === stepIdx }"
            @click="stepIdx = idx"
          ></button>
        </div>

        <div class="tour-actions">
          <button class="tour-skip" @click="closeWelcome">{{ t.tourSkip }}</button>
          <button class="tour-next" @click="nextStep">
            {{ stepIdx === steps.length - 1 ? t.tourDone : t.tourNext }}
            <ChevronRight v-if="stepIdx < steps.length - 1" :size="15" />
          </button>
        </div>
      </div>
    </div>

    <!-- Contextual mini-popover when entering Return Quiz or Make the Spin for the first time -->
    <div v-else-if="modeTip" class="mode-tip-popover" role="status">
      <div class="mode-tip-content">
        <span class="mode-tip-emoji">{{ modeTip === 'training' ? '🎯' : '🏓' }}</span>
        <p>{{ modeTipText }}</p>
      </div>
      <button class="mode-tip-btn" @click="dismissModeTip">{{ t.tourGotIt }}</button>
    </div>
  </Teleport>
</template>

<style scoped>
.tour-backdrop {
  position: fixed;
  inset: 0;
  z-index: 980;
  background: rgba(2, 6, 23, 0.72);
  backdrop-filter: blur(5px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.tour-card {
  width: 100%;
  max-width: 390px;
  background: #111827;
  border: 1px solid rgba(56, 189, 248, 0.38);
  border-radius: 16px;
  padding: 18px 20px;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.58);
  color: #f1f5f9;
}

.tour-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.tour-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: #7dd3fc;
  background: rgba(56, 189, 248, 0.14);
  padding: 4px 10px;
  border-radius: 99px;
}

.tour-close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.2);
  background: rgba(30, 41, 59, 0.7);
  color: #94a3b8;
}

.tour-title {
  margin: 0 0 8px;
  font-size: 17px;
  font-weight: 700;
}

.tour-body {
  margin: 0 0 16px;
  font-size: 13.5px;
  line-height: 1.5;
  color: #cbd5e1;
}

.tour-dots {
  display: flex;
  justify-content: center;
  gap: 7px;
  margin-bottom: 14px;
}

.tour-dot {
  width: 8px;
  height: 8px;
  border-radius: 99px;
  border: none;
  padding: 0;
  background: rgba(148, 163, 184, 0.35);
  transition: all 0.15s;
}

.tour-dot.active {
  width: 22px;
  background: #38bdf8;
}

.tour-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.tour-skip {
  border: none;
  background: transparent;
  color: #94a3b8;
  font-size: 12.5px;
  padding: 6px 4px;
}

.tour-next {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 9px 16px;
  border-radius: 10px;
  border: none;
  background: #38bdf8;
  color: #0f172a;
  font-size: 13px;
  font-weight: 700;
}

/* Contextual floating mode popover */
.mode-tip-popover {
  position: fixed;
  left: 50%;
  bottom: 72px;
  transform: translateX(-50%);
  z-index: 950;
  width: min(460px, calc(100vw - 24px));
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 14px;
  border-radius: 13px;
  background: rgba(15, 23, 42, 0.96);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(56, 189, 248, 0.5);
  box-shadow: 0 14px 40px rgba(0, 0, 0, 0.55);
  color: #f1f5f9;
}

.mode-tip-content {
  display: flex;
  align-items: flex-start;
  gap: 9px;
}

.mode-tip-emoji {
  font-size: 18px;
  line-height: 1.2;
}

.mode-tip-content p {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.42;
  color: #e2e8f0;
}

.mode-tip-btn {
  flex-shrink: 0;
  padding: 7px 12px;
  border-radius: 8px;
  border: none;
  background: #38bdf8;
  color: #0f172a;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
}
</style>
