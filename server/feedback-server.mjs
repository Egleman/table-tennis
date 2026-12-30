import http from 'node:http';

const PORT = Number(process.env.PORT || 3001);
const TG_BOT_TOKEN = process.env.TG_BOT_TOKEN || '';
const TG_CHAT_ID = process.env.TG_CHAT_ID || '';

// Simple in-memory rate limiter: max 3 messages per IP per 10 minutes
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 3;
const ipHits = new Map();

const CATEGORY_LABELS = {
  physics: 'Физика / Спин',
  ui: 'Интерфейс / Мобилка',
  feature: 'Новая функция',
  bug: 'Ошибка / Баг',
};

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function isRateLimited(ip) {
  const now = Date.now();
  const prev = (ipHits.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (prev.length >= RATE_MAX) {
    ipHits.set(ip, prev);
    return true;
  }
  prev.push(now);
  ipHits.set(ip, prev);
  return false;
}

function readJsonBody(req, maxBytes = 8192) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

async function sendToTelegram(text) {
  const url = `https://api.telegram.org/bot${TG_BOT_TOKEN}/sendMessage`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: TG_CHAT_ID,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Telegram API ${res.status}: ${body}`);
  }
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== 'POST' || !req.url?.startsWith('/api/feedback')) {
    res.writeHead(404);
    res.end(JSON.stringify({ ok: false, error: 'Not found' }));
    return;
  }

  if (!TG_BOT_TOKEN || !TG_CHAT_ID) {
    res.writeHead(503);
    res.end(JSON.stringify({ ok: false, error: 'Telegram bot is not configured' }));
    return;
  }

  const ip = getClientIp(req);
  if (isRateLimited(ip)) {
    res.writeHead(429);
    res.end(JSON.stringify({ ok: false, error: 'Too many requests, try again later' }));
    return;
  }

  try {
    const data = await readJsonBody(req);
    const message = typeof data.message === 'string' ? data.message.trim() : '';
    if (!message || message.length > 2000) {
      res.writeHead(400);
      res.end(JSON.stringify({ ok: false, error: 'Invalid message length' }));
      return;
    }

    const cat = CATEGORY_LABELS[data.category] || escapeHtml(data.category || 'Отзыв');
    const lang = data.lang === 'en' ? 'EN' : 'RU';
    const contact = typeof data.contact === 'string' ? data.contact.trim().slice(0, 120) : '';
    const setupUrl =
      typeof data.setupUrl === 'string' && /^https?:\/\//.test(data.setupUrl)
        ? data.setupUrl.slice(0, 500)
        : '';

    const lines = [
      `🏓 <b>Новый отзыв — TTSpin3D</b>`,
      `<b>Категория:</b> ${escapeHtml(cat)} (${lang})`,
      '',
      escapeHtml(message),
    ];

    if (contact) {
      lines.push('', `<b>Контакт:</b> ${escapeHtml(contact)}`);
    }
    if (setupUrl) {
      lines.push('', `🔗 <a href="${escapeHtml(setupUrl)}">Открыть ситуацию в тренажёре</a>`);
    }

    await sendToTelegram(lines.join('\n'));
    res.writeHead(200);
    res.end(JSON.stringify({ ok: true }));
  } catch (err) {
    console.error('[feedback-server]', err);
    res.writeHead(500);
    res.end(JSON.stringify({ ok: false, error: 'Delivery failed' }));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[feedback-server] listening on http://127.0.0.1:${PORT}/api/feedback`);
});
