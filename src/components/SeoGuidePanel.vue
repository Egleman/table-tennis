<script setup lang="ts">
import { computed } from 'vue';
import { SEO_PAGES, type SeoPageDef } from '../seo/pages.mjs';
import type { Lang } from '../i18n/translations';
import type { RubberType } from '../physics/types';

const props = defineProps<{
  lang: Lang;
  serveId: string;
  rubber: RubberType;
}>();

const currentPage = computed<SeoPageDef>(() => {
  const sameLang = SEO_PAGES.filter((p) => p.lang === props.lang);
  // Prefer matching rubber landing page when long_pips or antispin is active
  if (props.rubber === 'long_pips') {
    const lp = sameLang.find((p) => p.slug.endsWith('long-pips'));
    if (lp) return lp;
  }
  if (props.rubber === 'antispin') {
    const anti = sameLang.find((p) => p.slug.endsWith('antispin'));
    if (anti) return anti;
  }
  // Otherwise match current serve
  const byServe = sameLang.find(
    (p) => p.slug !== props.lang && p.preset.serve === props.serveId && p.preset.rubber === 'inverted'
  );
  return byServe ?? sameLang[0];
});

const relatedPages = computed(() =>
  SEO_PAGES.filter((p) => p.lang === props.lang && p.slug !== currentPage.value.slug)
);

const altPage = computed(() =>
  SEO_PAGES.find((p) => p.slug === currentPage.value.altSlug)
);

const labels = computed(() =>
  props.lang === 'ru'
    ? {
        sectionTitle: 'Справочник и разбор (SEO)',
        mistakesTitle: 'Частые ошибки',
        faqTitle: 'Частые вопросы',
        linksTitle: 'Все разборы подач и накладок:',
        altLangLabel: 'English version',
      }
    : {
        sectionTitle: 'Spin Guide & FAQ',
        mistakesTitle: 'Common Mistakes',
        faqTitle: 'FAQ',
        linksTitle: 'All serve & rubber guides:',
        altLangLabel: 'Русская версия',
      }
);

function pageHref(slug: string): string {
  const prefix = window.location.pathname.startsWith('/table-tennis') ? '/table-tennis/' : '/';
  return `${prefix}${slug}/`;
}
</script>

<template>
  <article class="seo-panel">
    <h1 class="seo-h1">{{ currentPage.h1 }}</h1>
    <p class="seo-lead">{{ currentPage.lead }}</p>

    <details class="seo-details">
      <summary>{{ labels.mistakesTitle }} &amp; {{ labels.faqTitle }}</summary>
      <ul class="seo-list">
        <li v-for="m in currentPage.mistakes" :key="m">{{ m }}</li>
      </ul>
      <dl class="seo-faq">
        <template v-for="item in currentPage.faq" :key="item.q">
          <dt>{{ item.q }}</dt>
          <dd>{{ item.a }}</dd>
        </template>
      </dl>
    </details>

    <nav class="seo-nav" :aria-label="labels.linksTitle">
      <div class="seo-nav-title">{{ labels.linksTitle }}</div>
      <div class="seo-links">
        <a
          v-for="p in relatedPages"
          :key="p.slug"
          :href="pageHref(p.slug)"
          class="seo-link"
        >
          {{ p.h1.split('—')[0].split(':')[0].trim() }}
        </a>
        <a v-if="altPage" :href="pageHref(altPage.slug)" class="seo-link alt">
          {{ labels.altLangLabel }}
        </a>
      </div>
    </nav>
  </article>
</template>

<style scoped>
.seo-panel {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 11px 12px;
}

.seo-h1 {
  margin: 0 0 6px;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.35;
  color: #e2e8f0;
}

.seo-lead {
  margin: 0 0 8px;
  font-size: 11.5px;
  line-height: 1.45;
  color: var(--text-muted);
}

.seo-details {
  margin-bottom: 8px;
  font-size: 11.5px;
  color: #cbd5e1;
}

.seo-details summary {
  cursor: pointer;
  color: #7dd3fc;
  font-weight: 600;
  margin-bottom: 4px;
}

.seo-list {
  margin: 6px 0 8px;
  padding-left: 16px;
  line-height: 1.45;
}

.seo-faq {
  margin: 0;
}

.seo-faq dt {
  font-weight: 600;
  color: #f1f5f9;
  margin-top: 6px;
}

.seo-faq dd {
  margin: 2px 0 0;
  color: var(--text-muted);
  line-height: 1.42;
}

.seo-nav-title {
  font-size: 11px;
  font-weight: 600;
  color: #94a3b8;
  margin-bottom: 6px;
}

.seo-links {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.seo-link {
  display: inline-block;
  padding: 3px 8px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.2);
  background: rgba(15, 23, 42, 0.6);
  color: #94a3b8;
  font-size: 11px;
  text-decoration: none;
  transition: all 0.14s;
}

.seo-link:hover {
  color: #e0f2fe;
  border-color: rgba(56, 189, 248, 0.5);
}

.seo-link.alt {
  color: #fde68a;
  border-color: rgba(245, 158, 11, 0.35);
}
</style>
