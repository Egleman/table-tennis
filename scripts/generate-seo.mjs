import fs from 'node:fs';
import path from 'node:path';
import { SEO_PAGES } from '../src/seo/pages.mjs';

const DIST_DIR = path.resolve(process.cwd(), 'dist');
const SITE_URL = (process.env.SITE_URL || 'https://egleman.github.io/table-tennis').replace(/\/+$/, '');

function esc(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildArticleHtml(page, prefix) {
  const sameLangPages = SEO_PAGES.filter((p) => p.lang === page.lang && p.slug !== page.slug);
  const altPage = SEO_PAGES.find((p) => p.slug === page.altSlug);
  const headings =
    page.lang === 'ru'
      ? {
          howToRead: 'Как распознать вращение',
          mistakes: 'Частые ошибки при приёме',
          howToReturn: 'Техника приёма и угол ракетки',
          faq: 'Частые вопросы',
          related: 'Другие подачи и накладки в 3D-тренажёре',
          switchLang: 'English version',
        }
      : {
          howToRead: 'How to Read the Spin',
          mistakes: 'Common Return Mistakes',
          howToReturn: 'Return Technique & Racket Angle',
          faq: 'Frequently Asked Questions',
          related: 'Explore Other Serves & Rubbers in 3D',
          switchLang: 'Русская версия',
        };

  const mistakesList = page.mistakes.map((m) => `<li>${esc(m)}</li>`).join('');
  const faqList = page.faq
    .map((item) => `<dt><strong>${esc(item.q)}</strong></dt><dd>${esc(item.a)}</dd>`)
    .join('');
  const relatedLinks = sameLangPages
    .map((p) => `<li><a href="${prefix}${p.slug}/">${esc(p.h1)}</a></li>`)
    .join('');
  const altLink = altPage
    ? `<p><a href="${prefix}${altPage.slug}/">${headings.switchLang}: ${esc(altPage.h1)}</a></p>`
    : '';

  return `<article class="seo-prerender" style="max-width:780px;margin:24px auto;padding:16px;font-family:sans-serif;color:#f1f5f9;line-height:1.55">
      <h1>${esc(page.h1)}</h1>
      <p>${esc(page.lead)}</p>
      <h2>${headings.howToRead}</h2>
      <p>${esc(page.howToRead)}</p>
      <h2>${headings.mistakes}</h2>
      <ul>${mistakesList}</ul>
      <h2>${headings.howToReturn}</h2>
      <p>${esc(page.howToReturn)}</p>
      <h2>${headings.faq}</h2>
      <dl>${faqList}</dl>
      <nav aria-label="${headings.related}">
        <h2>${headings.related}</h2>
        <ul>${relatedLinks}</ul>
        ${altLink}
      </nav>
    </article>`;
}

function buildJsonLd(page, canonicalUrl) {
  const webApp = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: page.lang === 'ru' ? 'TTSpin3D — СпинТренажёр' : 'TTSpin3D',
    url: canonicalUrl,
    applicationCategory: 'SportsApplication',
    operatingSystem: 'Web, iOS, Android',
    inLanguage: page.lang,
    isAccessibleForFree: true,
    description: page.description,
  };

  const faqPage = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: page.faq.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a,
      },
    })),
  };

  return `<script type="application/ld+json">${JSON.stringify([webApp, faqPage])}</script>`;
}

function rewriteRelativePaths(html, prefix) {
  return html
    .replace(/(href|src)="\.\/([^"]+)"/g, `$1="${prefix}$2"`)
    .replace(/(href|src)="\/assets\/([^"]+)"/g, `$1="${prefix}assets/$2"`);
}

function renderPageHtml(baseHtml, page) {
  const depth = page.slug.split('/').length;
  const prefix = '../'.repeat(depth);
  const canonicalUrl = `${SITE_URL}/${page.slug}/`;
  const altUrl = `${SITE_URL}/${page.altSlug}/`;
  const ogImageUrl = `${SITE_URL}/og-cover.png`;
  const altLang = page.lang === 'ru' ? 'en' : 'ru';

  let html = rewriteRelativePaths(baseHtml, prefix);

  // Set <html lang="...">
  html = html.replace(/<html lang="[^"]*">/, `<html lang="${page.lang}">`);

  // Replace <title>
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(page.title)}</title>`);

  // Replace meta description & keywords
  html = html.replace(
    /<meta\s+name="description"[\s\S]*?\/>/,
    `<meta name="description" content="${esc(page.description)}" />`
  );
  html = html.replace(
    /<meta\s+name="keywords"[\s\S]*?\/>/,
    `<meta name="keywords" content="${esc(page.keywords)}" />`
  );

  // Replace Open Graph & Twitter tags
  html = html.replace(
    /<meta\s+property="og:title"[\s\S]*?\/>/,
    `<meta property="og:title" content="${esc(page.title)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:description"[\s\S]*?\/>/,
    `<meta property="og:description" content="${esc(page.description)}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:title"[\s\S]*?\/>/,
    `<meta name="twitter:title" content="${esc(page.title)}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:description"[\s\S]*?\/>/,
    `<meta name="twitter:description" content="${esc(page.description)}" />`
  );

  // Replace existing JSON-LD block with page-specific WebApplication + FAQPage + canonical/hreflang/og:image
  const extraHead = [
    `<link rel="canonical" href="${canonicalUrl}" />`,
    `<link rel="alternate" hreflang="${page.lang}" href="${canonicalUrl}" />`,
    `<link rel="alternate" hreflang="${altLang}" href="${altUrl}" />`,
    `<link rel="alternate" hreflang="x-default" href="${SITE_URL}/en/" />`,
    `<meta property="og:url" content="${canonicalUrl}" />`,
    `<meta property="og:image" content="${ogImageUrl}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:image" content="${ogImageUrl}" />`,
    buildJsonLd(page, canonicalUrl),
    `<script>window.__SEO_PRESET__=${JSON.stringify(page.preset)};</script>`,
  ].join('\n    ');

  html = html.replace(
    /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
    extraHead
  );

  // Pre-render semantic article inside #app (Vue replaces #app smoothly on mount)
  html = html.replace(
    /<div id="app"><\/div>/,
    `<div id="app">${buildArticleHtml(page, prefix)}</div>`
  );

  return html;
}

function generateSitemap() {
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    `  <url>
    <loc>${SITE_URL}/</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>`,
  ];

  for (const page of SEO_PAGES) {
    const loc = `${SITE_URL}/${page.slug}/`;
    const altLoc = `${SITE_URL}/${page.altSlug}/`;
    const altLang = page.lang === 'ru' ? 'en' : 'ru';
    const priority = page.slug === 'ru' || page.slug === 'en' ? '0.95' : '0.85';
    urls.push(`  <url>
    <loc>${loc}</loc>
    <xhtml:link rel="alternate" hreflang="${page.lang}" href="${loc}" />
    <xhtml:link rel="alternate" hreflang="${altLang}" href="${altLoc}" />
    <lastmod>${today}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>${priority}</priority>
  </url>`);
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join('\n')}
</urlset>
`;
}

function main() {
  const indexPath = path.join(DIST_DIR, 'index.html');
  if (!fs.existsSync(indexPath)) {
    throw new Error('dist/index.html not found — run `vite build` first.');
  }

  const baseHtml = fs.readFileSync(indexPath, 'utf8');

  // Enhance root index.html with og:image & canonical
  const rootOgImage = `${SITE_URL}/og-cover.png`;
  const enhancedRoot = baseHtml.replace(
    '</head>',
    `    <link rel="canonical" href="${SITE_URL}/" />
    <link rel="alternate" hreflang="ru" href="${SITE_URL}/ru/" />
    <link rel="alternate" hreflang="en" href="${SITE_URL}/en/" />
    <link rel="alternate" hreflang="x-default" href="${SITE_URL}/en/" />
    <meta property="og:url" content="${SITE_URL}/" />
    <meta property="og:image" content="${rootOgImage}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:image" content="${rootOgImage}" />
  </head>`
  );
  fs.writeFileSync(indexPath, enhancedRoot, 'utf8');

  // Emit all 20 static SEO pages
  for (const page of SEO_PAGES) {
    const outDir = path.join(DIST_DIR, page.slug);
    fs.mkdirSync(outDir, { recursive: true });
    const rendered = renderPageHtml(baseHtml, page);
    fs.writeFileSync(path.join(outDir, 'index.html'), rendered, 'utf8');
  }

  // Emit sitemap.xml & robots.txt
  fs.writeFileSync(path.join(DIST_DIR, 'sitemap.xml'), generateSitemap(), 'utf8');
  fs.writeFileSync(
    path.join(DIST_DIR, 'robots.txt'),
    `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`,
    'utf8'
  );

  console.log(`[generate-seo] Generated ${SEO_PAGES.length} static SEO pages + sitemap.xml (SITE_URL=${SITE_URL})`);
}

main();
