<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { X, Send, CheckCircle2, MessageSquarePlus } from 'lucide-vue-next';
import { UI_TEXT, type Lang } from '../i18n/translations';

const props = defineProps<{
  open: boolean;
  lang: Lang;
  currentSetupUrl: string;
}>();

const emit = defineEmits<{
  close: [];
}>();

// Points to the VPS Telegram relay (/api/feedback) when enabled via VITE_FEEDBACK_ENDPOINT
const FEEDBACK_ENDPOINT = import.meta.env.VITE_FEEDBACK_ENDPOINT || '';

type FeedbackCategory = 'physics' | 'ui' | 'feature' | 'bug';

const t = computed(() => UI_TEXT[props.lang]);
const category = ref<FeedbackCategory>('physics');
const message = ref('');
const contact = ref('');
const honeypot = ref('');
const openedAt = ref(Date.now());
const attachSetup = ref(true);
const submitting = ref(false);
const submittedMode = ref<'api' | 'local' | null>(null);

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      openedAt.value = Date.now();
      honeypot.value = '';
    }
  }
);

const categories = computed<{ id: FeedbackCategory; label: string }[]>(() => [
  { id: 'physics', label: t.value.feedbackCatPhysics },
  { id: 'ui', label: t.value.feedbackCatUi },
  { id: 'feature', label: t.value.feedbackCatFeature },
  { id: 'bug', label: t.value.feedbackCatBug },
]);

async function handleSubmit() {
  const trimmed = message.value.trim();
  if (!trimmed || submitting.value) return;

  submitting.value = true;
  const payload = {
    category: category.value,
    lang: props.lang,
    message: trimmed,
    contact: contact.value.trim() || undefined,
    setupUrl: attachSetup.value ? props.currentSetupUrl : undefined,
    website: honeypot.value,
    elapsedMs: Date.now() - openedAt.value,
    userAgent: navigator.userAgent,
    timestamp: new Date().toISOString(),
  };

  if (FEEDBACK_ENDPOINT) {
    try {
      const res = await fetch(FEEDBACK_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        submittedMode.value = 'api';
        message.value = '';
        submitting.value = false;
        return;
      }
    } catch {
      // fall through to local save + clipboard
    }
  }

  // Fallback before backend endpoint is connected: persist locally & copy formatted text
  try {
    const existing = JSON.parse(localStorage.getItem('spinlab_feedback_drafts') || '[]');
    existing.push(payload);
    localStorage.setItem('spinlab_feedback_drafts', JSON.stringify(existing.slice(-20)));
  } catch {
    // ignore storage quota errors
  }

  const formatted = [
    `[TTSpin3D Feedback | ${payload.category}]`,
    payload.message,
    payload.contact ? `Contact: ${payload.contact}` : '',
    payload.setupUrl ? `Setup: ${payload.setupUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    await navigator.clipboard.writeText(formatted);
  } catch {
    // ignore clipboard errors
  }

  submittedMode.value = 'local';
  message.value = '';
  submitting.value = false;
}

function closeModal() {
  submittedMode.value = null;
  emit('close');
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="modal-backdrop" @click.self="closeModal">
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-head">
          <div class="modal-title-row">
            <MessageSquarePlus :size="19" class="head-icon" />
            <h3>{{ t.feedbackTitle }}</h3>
          </div>
          <button class="modal-close" @click="closeModal" :aria-label="t.close">
            <X :size="18" />
          </button>
        </div>

        <template v-if="submittedMode">
          <div class="sent-box">
            <CheckCircle2 :size="32" class="sent-icon" />
            <h4>{{ t.feedbackSentTitle }}</h4>
            <p>{{ submittedMode === 'api' ? t.feedbackSentApi : t.feedbackSentLocal }}</p>
            <button class="submit-btn" @click="closeModal">{{ t.close }}</button>
          </div>
        </template>

        <form v-else class="fb-form" @submit.prevent="handleSubmit">
          <p class="modal-intro">{{ t.feedbackIntro }}</p>

          <div class="cat-grid">
            <button
              v-for="c in categories"
              :key="c.id"
              type="button"
              class="cat-chip"
              :class="{ active: category === c.id }"
              @click="category = c.id"
            >
              {{ c.label }}
            </button>
          </div>

          <textarea
            v-model="message"
            class="fb-textarea"
            rows="4"
            required
            :placeholder="t.feedbackPlaceholder"
          ></textarea>

          <input
            v-model="contact"
            type="text"
            class="fb-input"
            :placeholder="t.feedbackContactPlaceholder"
          />

          <!-- Invisible honeypot trap for automated spam bots -->
          <input
            v-model="honeypot"
            type="text"
            name="website"
            class="hp-field"
            tabindex="-1"
            autocomplete="off"
            aria-hidden="true"
          />

          <label class="fb-check">
            <input type="checkbox" v-model="attachSetup" />
            <span>{{ t.feedbackAttachState }}</span>
          </label>

          <button type="submit" class="submit-btn" :disabled="!message.trim() || submitting">
            <Send :size="15" />
            {{ t.feedbackSend }}
          </button>
        </form>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: rgba(2, 6, 23, 0.78);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.modal-card {
  width: 100%;
  max-width: 450px;
  background: #111827;
  border: 1px solid rgba(148, 163, 184, 0.24);
  border-radius: 16px;
  padding: 18px 20px;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
  color: #f1f5f9;
}

.modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.modal-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.head-icon {
  color: #38bdf8;
}

.modal-head h3 {
  margin: 0;
  font-size: 16.5px;
  font-weight: 700;
}

.modal-close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.2);
  background: rgba(30, 41, 59, 0.7);
  color: #94a3b8;
}

.modal-close:hover {
  color: #fff;
}

.modal-intro {
  margin: 0 0 12px;
  font-size: 12.5px;
  line-height: 1.48;
  color: #cbd5e1;
}

.fb-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.cat-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 6px;
}

.cat-chip {
  padding: 7px 8px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.18);
  background: rgba(30, 41, 59, 0.65);
  color: #94a3b8;
  font-size: 12px;
  font-weight: 500;
}

.cat-chip.active {
  background: rgba(56, 189, 248, 0.2);
  border-color: #38bdf8;
  color: #e0f2fe;
}

.fb-textarea,
.fb-input {
  width: 100%;
  border-radius: 10px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  background: rgba(15, 23, 42, 0.85);
  color: #f1f5f9;
  font-family: inherit;
  font-size: 13px;
  padding: 10px 12px;
  resize: vertical;
}

.fb-textarea:focus,
.fb-input:focus {
  outline: none;
  border-color: #38bdf8;
}

.hp-field {
  position: absolute;
  left: -9999px;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

.fb-check {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: #94a3b8;
  cursor: pointer;
}

.submit-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 10px 14px;
  border-radius: 10px;
  border: none;
  background: #38bdf8;
  color: #0f172a;
  font-size: 13.5px;
  font-weight: 600;
}

.submit-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.sent-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 8px;
  padding: 14px 4px 6px;
}

.sent-icon {
  color: #4ade80;
}

.sent-box h4 {
  margin: 0;
  font-size: 16px;
}

.sent-box p {
  margin: 0 0 8px;
  font-size: 13px;
  line-height: 1.45;
  color: #cbd5e1;
}
</style>
