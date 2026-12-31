import { createServer } from 'vite';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

const port = 5188;
const folder = resolve('serve-edits');
const origins = new Set(['localhost', '127.0.0.1'].map(host => 'http://' + host + ':' + port));
const revision = text => createHash('sha256').update(text).digest('hex');
const writing = new Set();

function valid(data, id) {
  return data?.version === 1 && data.serve === id && Array.isArray(data.keys)
    && data.keys.length <= 1381 && data.keys.every((k, i) =>
      Number.isInteger(k.ms) && k.ms >= 0 && k.ms <= 1380 && (!i || data.keys[i-1].ms < k.ms)
      && typeof k.note === 'string' && k.note.length <= 1000 && k.angles
      && Object.entries(k.angles).every(([name, v]) => /^(RightArm|RightForeArm|RightHand|LeftArm|LeftForeArm|LeftHand|Spine2|racket)$/.test(name)
        && Array.isArray(v) && v.length === 3 && v.every(x => Number.isFinite(x) && Math.abs(x) <= 180)));
}

const editor = await createServer({
  server: { host: '127.0.0.1', port, strictPort: true, cors: false, watch: { ignored: ['**/serve-edits/**'] } },
  plugins: [{
    name: 'local-pose-editor',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url === '/') req.url = '/scripts/pose-editor/index.html';
        if (!req.url.startsWith('/pose-file/')) return next();
        const reply = (code, payload = {}) => {
          res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
          res.end(JSON.stringify(payload));
        };
        const id = req.url.slice('/pose-file/'.length);
        if (!/^[a-z][a-z0-9_]{0,40}$/.test(id)) return reply(400);
        const origin = 'http://' + req.headers.host;
        if (!origins.has(origin)) return reply(403);
        const save = req.method === 'POST';
        if (save && (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json')) return reply(403);
        if (!save && req.method !== 'GET') return reply(405);
        const path = resolve(folder, id + '.json');
        if (save && writing.has(id)) return reply(409);
        if (save) writing.add(id);
        try {
          const content = await readFile(path, 'utf8').catch(err => {
            if (err.code === 'ENOENT') return '';
            throw err;
          });
          const rev = revision(content);
          if (!save) return reply(200, { rev, data: content ? JSON.parse(content) : null });
          if (req.headers['if-match'] !== rev) return reply(409);
          let body = '';
          req.setEncoding('utf8');
          for await (const chunk of req) {
            body += chunk;
            if (body.length > 5000000) return reply(413);
          }
          const data = JSON.parse(body);
          if (!valid(data, id)) return reply(400);
          const json = JSON.stringify(data, null, 2) + '\n';
          await mkdir(folder, { recursive: true });
          const tmp = path + '.' + process.pid + '.tmp';
          await writeFile(tmp, json, { flag: 'wx' });
          await rename(tmp, path);
          reply(200, { rev: revision(json) });
        } catch (error) {
          console.error(error);
          reply(500);
        } finally {
          if (save) writing.delete(id);
        }
      });
    },
  }],
});
await editor.listen();
editor.printUrls();
