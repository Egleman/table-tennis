<script setup lang="ts">
import { computed, ref } from 'vue';
import { X, Heart, ExternalLink } from 'lucide-vue-next';
import { UI_TEXT, type Lang } from '../i18n/translations';

const props = defineProps<{
  open: boolean;
  lang: Lang;
}>();

const emit = defineEmits<{
  close: [];
}>();

// Replace these URLs with your real YooMoney / SBP / Tribute / Boosty links once created
const DONATION_LINKS = {
  ru: 'https://yoomoney.ru/to/4100119723446634',
  global: 'https://boosty.to/ttspin3d/donate',
};

const t = computed(() => UI_TEXT[props.lang]);
const selectedTier = ref<number>(1);
const showSoonToast = ref(false);

const tiers = computed(() =>
  props.lang === 'ru'
    ? [
        { icon: '⚪', label: t.value.supportTier1, amount: '100 ₽' },
        { icon: '☕', label: t.value.supportTier2, amount: '250 ₽' },
        { icon: '🏓', label: t.value.supportTier3, amount: '500 ₽' },
        { icon: '❤️', label: t.value.supportTier4, amount: '1 000 ₽' },
        { icon: '💝', label: t.value.supportCustom, amount: 'Любая' },
      ]
    : [
        { icon: '⚪', label: t.value.supportTier1, amount: '$2' },
        { icon: '☕', label: t.value.supportTier2, amount: '$5' },
        { icon: '🏓', label: t.value.supportTier3, amount: '$10' },
        { icon: '❤️', label: t.value.supportTier4, amount: '$20' },
        { icon: '💝', label: t.value.supportCustom, amount: 'Any' },
      ]
);

function openPayLink(channel: 'ru' | 'global') {
  const url = DONATION_LINKS[channel] || DONATION_LINKS.global || DONATION_LINKS.ru;
  if (url) {
    window.open(url, '_blank', 'noopener,noreferrer');
  } else {
    showSoonToast.value = true;
    setTimeout(() => {
      showSoonToast.value = false;
    }, 3500);
  }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="modal-backdrop" @click.self="emit('close')">
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-head">
          <div class="modal-title-row">
            <span class="modal-emoji">🏓</span>
            <h3>{{ t.supportModalTitle }}</h3>
          </div>
          <button class="modal-close" @click="emit('close')" :aria-label="t.close">
            <X :size="18" />
          </button>
        </div>

        <p class="modal-intro">{{ t.supportModalIntro }}</p>

        <div class="tier-list">
          <button
            v-for="(tier, idx) in tiers"
            :key="tier.label"
            class="tier-row"
            :class="{ active: selectedTier === idx }"
            @click="selectedTier = idx"
          >
            <span class="tier-left">
              <span class="tier-icon">{{ tier.icon }}</span>
              <span class="tier-label">{{ tier.label }}</span>
            </span>
            <strong class="tier-amount">{{ tier.amount }}</strong>
          </button>
        </div>

        <div class="pay-actions">
          <button class="pay-btn primary" @click="openPayLink('ru')">
            <Heart :size="15" />
            {{ t.supportPayRu }}
            <ExternalLink :size="13" />
          </button>
          <button class="pay-btn secondary" @click="openPayLink('global')">
            {{ t.supportPayGlobal }}
            <ExternalLink :size="13" />
          </button>
        </div>

        <p v-if="showSoonToast" class="soon-note">{{ t.supportSoonNote }}</p>
        <p class="modal-footer">{{ t.supportModalFooter }}</p>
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
  max-width: 440px;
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

.modal-emoji {
  font-size: 20px;
}

.modal-head h3 {
  margin: 0;
  font-size: 17px;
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
  margin: 0 0 14px;
  font-size: 13px;
  line-height: 1.5;
  color: #cbd5e1;
}

.tier-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin-bottom: 14px;
}

.tier-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid rgba(148, 163, 184, 0.16);
  background: rgba(30, 41, 59, 0.65);
  color: #e2e8f0;
  font-size: 13.5px;
  transition: all 0.14s;
}

.tier-row:hover {
  border-color: rgba(245, 158, 11, 0.5);
}

.tier-row.active {
  background: rgba(245, 158, 11, 0.16);
  border-color: #f59e0b;
}

.tier-left {
  display: flex;
  align-items: center;
  gap: 9px;
}

.tier-icon {
  font-size: 16px;
}

.tier-amount {
  color: #fde68a;
  font-variant-numeric: tabular-nums;
}

.pay-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-bottom: 10px;
}

.pay-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 10px 10px;
  border-radius: 10px;
  font-size: 12.5px;
  font-weight: 600;
  border: 1px solid transparent;
}

.pay-btn.primary {
  background: #f59e0b;
  color: #0f172a;
}

.pay-btn.secondary {
  background: rgba(56, 189, 248, 0.16);
  border-color: rgba(56, 189, 248, 0.45);
  color: #e0f2fe;
}

.soon-note {
  margin: 0 0 8px;
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(56, 189, 248, 0.12);
  border: 1px solid rgba(56, 189, 248, 0.3);
  color: #bae6fd;
  font-size: 12px;
  text-align: center;
}

.modal-footer {
  margin: 0;
  font-size: 11.5px;
  color: #94a3b8;
  text-align: center;
}
</style>
