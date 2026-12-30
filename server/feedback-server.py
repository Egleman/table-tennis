#!/usr/bin/env python3
"""Lightweight zero-dependency feedback relay for TTSpin3D -> Telegram + local JSONL log."""

import html
import json
import os
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = int(os.environ.get("PORT", "3001"))
TG_BOT_TOKEN = os.environ.get("TG_BOT_TOKEN", "").strip()
TG_CHAT_ID = os.environ.get("TG_CHAT_ID", "").strip()
LOG_FILE = os.environ.get("FEEDBACK_LOG", "/var/www/ttspin3d/feedback.jsonl")

ALLOWED_ORIGINS = {
    "https://ttspin3d.ru",
    "http://ttspin3d.ru",
    "https://www.ttspin3d.ru",
    "http://www.ttspin3d.ru",
    "http://80.64.24.141",
    "https://egleman.github.io",
}

RATE_WINDOW = 600        # 10 minutes per IP
RATE_MAX = 3
GLOBAL_WINDOW = 3600     # 1 hour global Telegram fuse
GLOBAL_TG_MAX = 25
MIN_FILL_MS = 2000       # Reject instant scripted submissions (< 2s)

ip_hits: dict[str, list[float]] = {}
global_tg_hits: list[float] = []

CATEGORY_LABELS = {
    "physics": "Физика / Спин",
    "ui": "Интерфейс / Мобилка",
    "feature": "Новая функция",
    "bug": "Ошибка / Баг",
}


def is_rate_limited(ip: str) -> bool:
    now = time.time()
    hits = [t for t in ip_hits.get(ip, []) if now - t < RATE_WINDOW]
    if len(hits) >= RATE_MAX:
        ip_hits[ip] = hits
        return True
    hits.append(now)
    ip_hits[ip] = hits
    return False


def can_send_telegram_globally() -> bool:
    global global_tg_hits
    now = time.time()
    global_tg_hits = [t for t in global_tg_hits if now - t < GLOBAL_WINDOW]
    if len(global_tg_hits) >= GLOBAL_TG_MAX:
        return False
    global_tg_hits.append(now)
    return True


def send_telegram(text: str) -> None:
    if not TG_BOT_TOKEN or not TG_CHAT_ID:
        return
    if not can_send_telegram_globally():
        print("[feedback] global hourly TG limit reached, saved to disk only", flush=True)
        return
    url = f"https://api.telegram.org/bot{TG_BOT_TOKEN}/sendMessage"
    payload = json.dumps(
        {
            "chat_id": TG_CHAT_ID,
            "text": text,
            "parse_mode": "HTML",
            "disable_web_page_preview": True,
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        url, data=payload, headers={"Content-Type": "application/json"}, method="POST"
    )
    with urllib.request.urlopen(req, timeout=8) as resp:
        if resp.status >= 400:
            raise RuntimeError(f"Telegram HTTP {resp.status}")


class FeedbackHandler(BaseHTTPRequestHandler):
    def _write_cors(self) -> None:
        origin = (self.headers.get("Origin") or "").rstrip("/")
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Accept")

    def _send_json(self, status: int, body: dict) -> None:
        raw = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._write_cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._write_cors()
        self.end_headers()

    def do_POST(self) -> None:
        if not self.path.startswith("/api/feedback"):
            self._send_json(404, {"ok": False, "error": "Not found"})
            return

        # 1. Origin check (block cross-site form spam from external domains)
        origin = (self.headers.get("Origin") or "").rstrip("/")
        if origin and origin not in ALLOWED_ORIGINS:
            self._send_json(403, {"ok": False, "error": "Forbidden origin"})
            return

        fwd = self.headers.get("X-Forwarded-For", "")
        ip = fwd.split(",")[0].strip() if fwd else self.client_address[0]

        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 8192:
                self._send_json(400, {"ok": False, "error": "Invalid payload size"})
                return
            data = json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception:
            self._send_json(400, {"ok": False, "error": "Invalid JSON"})
            return

        # 2. Honeypot trap: silently accept & drop if hidden `website` field was filled by a bot
        if str(data.get("website", "") or "").strip():
            self._send_json(200, {"ok": True})
            return

        # 3. Minimum fill time check (< 2s => automated script)
        elapsed_ms = data.get("elapsedMs")
        if isinstance(elapsed_ms, (int, float)) and elapsed_ms < MIN_FILL_MS:
            self._send_json(200, {"ok": True})
            return

        # 4. Per-IP rate limit
        if is_rate_limited(ip):
            self._send_json(429, {"ok": False, "error": "Too many requests"})
            return

        message = str(data.get("message", "")).strip()
        if not message or len(message) > 2000:
            self._send_json(400, {"ok": False, "error": "Invalid message"})
            return

        cat_key = str(data.get("category", "other"))
        cat_label = CATEGORY_LABELS.get(cat_key, cat_key[:40])
        lang = "EN" if data.get("lang") == "en" else "RU"
        contact = str(data.get("contact", "") or "").strip()[:120]
        setup_url = str(data.get("setupUrl", "") or "").strip()[:500]
        if setup_url and not setup_url.startswith(("http://", "https://")):
            setup_url = ""

        # Keep only the latest 50 records on disk (~25 KB max) as a safety backup
        record = {
            "ts": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "ip": ip,
            "category": cat_key,
            "lang": lang,
            "message": message,
            "contact": contact,
            "setupUrl": setup_url,
        }
        try:
            existing: list[str] = []
            if os.path.exists(LOG_FILE):
                with open(LOG_FILE, "r", encoding="utf-8") as f:
                    existing = [line.rstrip("\n") for line in f if line.strip()]
            existing.append(json.dumps(record, ensure_ascii=False))
            with open(LOG_FILE, "w", encoding="utf-8") as f:
                f.write("\n".join(existing[-50:]) + "\n")
        except Exception as err:
            print(f"[feedback] log write error: {err}", flush=True)

        lines = [
            "🏓 <b>Новый отзыв — TTSpin3D</b>",
            f"<b>Категория:</b> {html.escape(cat_label)} ({lang})",
            "",
            html.escape(message),
        ]
        if contact:
            lines.extend(["", f"<b>Контакт:</b> {html.escape(contact)}"])
        if setup_url:
            lines.extend(["", f'🔗 <a href="{html.escape(setup_url)}">Открыть ситуацию в тренажёре</a>'])

        try:
            send_telegram("\n".join(lines))
        except Exception as err:
            print(f"[feedback] telegram error: {err}", flush=True)

        self._send_json(200, {"ok": True})

    def log_message(self, fmt: str, *args) -> None:
        return


if __name__ == "__main__":
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), FeedbackHandler)
    print(f"[feedback] listening on http://127.0.0.1:{PORT}/api/feedback", flush=True)
    srv.serve_forever()
