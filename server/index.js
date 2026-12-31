import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { safeEqualHex, verifyPassword, generateScryptHash } from './passwordHash.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const RAW_JSON = path.join(ROOT, 'songs.raw.json');

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const rawLine of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    if (process.env[key] !== undefined) continue;
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    process.env[key] = value;
  }
}

loadEnvFile('/.env');
loadEnvFile(path.join(ROOT, '.env'));

const PORT = Number(process.env.PORT || 5210);
const COOKIE_SECURE = process.env.COOKIE_SECURE !== 'false';
const MEDIA_TTL = Number(process.env.MEDIA_TTL_SECONDS || 3600) * 1000;
const ALLOWED_PROXY_FIELDS = new Set(['url', 'lrc', 'cover']);
const PROXY_FIELDS = new Set(
  (process.env.PROXY_FIELDS || 'url,lrc,cover').split(',').map(s => s.trim()).filter(f => ALLOWED_PROXY_FIELDS.has(f))
);
const PROXY_KINDS = new Set(
  [...PROXY_FIELDS].map(f => (f === 'url' ? 'audio' : f))
);

const VAULT_SALT = process.env.VAULT_SALT;
const LEVEL_1_PASSWORD_HASH = process.env.LEVEL_1_PASSWORD_HASH;
const LEVEL_2_PASSWORD_HASH = process.env.LEVEL_2_PASSWORD_HASH;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

if (!VAULT_SALT) {
  console.error('[startup] 缺少必需环境变量 VAULT_SALT，请在 /.env 或项目 .env 中配置后再启动。');
  process.exit(1);
}
for (const key of ['LEVEL_1_PASSWORD_HASH', 'LEVEL_2_PASSWORD_HASH']) {
  if (!process.env[key]) {
    console.error(`[startup] 缺少必需环境变量 ${key}，请在 1Panel 环境变量或 /.env 中配置后再启动。`);
    process.exit(1);
  }
}

let rawSongs = [];

function loadSongs() {
  const parsed = JSON.parse(fs.readFileSync(RAW_JSON, 'utf8'));
  if (!Array.isArray(parsed)) throw new Error('songs.raw.json 必须是歌曲数组 []');
  rawSongs = parsed;
}

function mediaToken(sid, index, song, exp) {
  return crypto.createHmac('sha256', SESSION_SECRET)
    .update(`media:${VAULT_SALT}:${sid}:${index}:${song.name || ''}:${exp}`)
    .digest('hex').slice(0, 24);
}

function isHidden(song) {
  return song.hide === 'true' || song.hide === true;
}

function toClientSong(song, index, sid, exp) {
  const token = mediaToken(sid, index, song, exp);
  const base = `/api/media/${index}.${exp}.${token}`;
  const out = { ...song };
  if (PROXY_FIELDS.has('url') && song.url) out.url = `${base}/audio`;
  if (PROXY_FIELDS.has('lrc') && song.lrc) out.lrc = `${base}/lrc`;
  if (PROXY_FIELDS.has('cover') && song.cover) out.cover = `${base}/cover`;
  return out;
}

loadSongs();

const sessions = new Map();
const SESSION_TTL = 12 * 60 * 60 * 1000;
const attempts = new Map();

function getCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

function getSession(req, res, createIfMissing = false) {
  const sid = getCookies(req).rm_sid;
  if (sid && sessions.has(sid)) {
    const s = sessions.get(sid);
    if (s.exp > Date.now()) return s;
    sessions.delete(sid);
  }
  if (!createIfMissing) return null;
  const newSid = crypto.randomBytes(32).toString('hex');
  const session = { sid: newSid, level1: false, level2: false, exp: Date.now() + SESSION_TTL, mediaExp: Date.now() + SESSION_TTL };
  sessions.set(newSid, session);
  const attrs = [`rm_sid=${newSid}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=43200'];
  if (COOKIE_SECURE) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
  return session;
}

function isMediaRequestAllowed(req, kind) {
  const dest = req.headers['sec-fetch-dest'];
  let sameOrigin = false;
  try { sameOrigin = new URL(req.headers['referer'] || '').host === (req.headers['host'] || ''); }
  catch { sameOrigin = false; }
  if (dest) {
    if (kind === 'audio') {
      // <audio> 元素或 getAudioMetadata 的 Range fetch；拒绝 document/navigate 直接打开
      return dest === 'audio' || (dest === 'empty' && !!req.headers['range'] && sameOrigin);
    }
    return dest !== 'document' && dest !== '';
  }
  // Safari 等不发送 Sec-Fetch-* 的浏览器：音频要求 Range，并要求同源 Referer
  return sameOrigin && (kind !== 'audio' || !!req.headers['range']);
}

function rateLimited(key) {
  const now = Date.now();
  const rec = attempts.get(key) || { count: 0, reset: now + 5 * 60 * 1000 };
  if (rec.reset < now) { rec.count = 0; rec.reset = now + 5 * 60 * 1000; }
  rec.count += 1;
  attempts.set(key, rec);
  return rec.count > 15;
}

function sendJson(res, status, obj, headers = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    ...headers,
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes = 4 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new Error('payload too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

function isPrivateHost(hostname) {
  if (hostname === 'localhost' || hostname === '::1' || hostname.endsWith('.local')) return true;
  if (hostname.startsWith('127.') || hostname.startsWith('10.') || hostname.startsWith('192.168.') || hostname.startsWith('169.254.')) return true;
  const m = /^(\d+)\.(\d+)\./.exec(hostname);
  return !!(m && Number(m[1]) === 172 && Number(m[2]) >= 16 && Number(m[2]) <= 31);
}

const mediaCache = new Map();
const MEDIA_CACHE_TTL = 6 * 60 * 60 * 1000;
const MEDIA_CACHE_MAX = 120;

function getCachedMedia(key) {
  const hit = mediaCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.ts > MEDIA_CACHE_TTL) { mediaCache.delete(key); return null; }
  mediaCache.delete(key);
  mediaCache.set(key, hit);
  return hit;
}

function setCachedMedia(key, data) {
  if (mediaCache.size >= MEDIA_CACHE_MAX) mediaCache.delete(mediaCache.keys().next().value);
  mediaCache.set(key, { ...data, ts: Date.now() });
}

async function proxyMedia(req, res, realUrl, kind) {
  let target;
  try { target = new URL(realUrl); }
  catch { return sendJson(res, 404, { error: 'media not found' }); }
  if (!['http:', 'https:'].includes(target.protocol) || isPrivateHost(target.hostname)) {
    return sendJson(res, 400, { error: 'invalid media target' });
  }
  const cacheable = kind !== 'audio' && req.method === 'GET' && !req.headers.range;
  if (cacheable) {
    const hit = getCachedMedia(realUrl);
    if (hit) {
      res.writeHead(200, { 'Content-Type': hit.contentType, 'Content-Length': hit.body.length, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(req.method === 'HEAD' ? undefined : hit.body);
      return;
    }
  }
  const headers = {};
  if (req.headers.range) headers.Range = String(req.headers.range);
  try {
    const upstream = await fetch(target, { headers, redirect: 'follow' });
    const out = { 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
    for (const key of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified']) {
      if (upstream.headers.has(key)) out[key] = upstream.headers.get(key);
    }
    if (cacheable && upstream.ok) {
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length <= 2 * 1024 * 1024) setCachedMedia(realUrl, { body: buf, contentType: out['content-type'] || 'application/octet-stream' });
      delete out['content-length'];
      res.writeHead(upstream.status, { ...out, 'Content-Length': buf.length });
      res.end(buf);
      return;
    }
    res.writeHead(upstream.status, out);
    if (req.method === 'HEAD' || !upstream.body) { res.end(); return; }
    const reader = upstream.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!res.write(value)) await new Promise(resolve => res.once('drain', resolve));
    }
    res.end();
  } catch {
    if (!res.headersSent) sendJson(res, 502, { error: 'upstream media unavailable' });
    else res.end();
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);

  try {
    if (pathname === '/api/songs' && req.method === 'GET') {
      const session = getSession(req, res, true);
      // 媒体令牌有效期与会话一致，整个会话内同一首歌的代理地址保持不变，
      // 解锁/重新锁定隐藏歌曲时不会因链接变化导致正在播放的歌曲被重载。
      const exp = session.mediaExp || session.exp;
      const songs = rawSongs.map((song, index) => ({ song, index }))
        .filter(({ song }) => session.level1 || !isHidden(song))
        .map(({ song, index }) => toClientSong(song, index, session.sid, exp));
      return sendJson(res, 200, {
        songs, level1: session.level1, level2: session.level2,
        hiddenCount: session.level1 ? 0 : rawSongs.filter(isHidden).length,
      });
    }

    if (pathname === '/api/auth' && req.method === 'POST') {
      const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || 'unknown';
      if (rateLimited(`auth:${ip}`)) return sendJson(res, 429, { error: 'too many attempts' });
      const body = await readJsonBody(req, 4096);
      if (body.action === 'logout') {
        const sid = getCookies(req).rm_sid;
        if (sid) sessions.delete(sid);
        const attrs = ['rm_sid=', 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
        if (COOKIE_SECURE) attrs.push('Secure');
        res.setHeader('Set-Cookie', attrs.join('; '));
        return sendJson(res, 200, { ok: true, level1: false, level2: false });
      }
      const level = Number(body.level);
      const targetHash = level === 2 ? LEVEL_2_PASSWORD_HASH : LEVEL_1_PASSWORD_HASH;
      if (!verifyPassword(String(body.password || ''), targetHash)) return sendJson(res, 401, { error: 'invalid password' });
      const session = getSession(req, res, true);
      if (level === 2) { session.level2 = true; session.level1 = true; }
      else session.level1 = true;
      return sendJson(res, 200, { ok: true, level1: session.level1, level2: session.level2 });
    }

    // 二级管理员可在服务端直接生成规范 scrypt 哈希，无需依赖外部网站
    if (pathname === '/api/auth/hash' && req.method === 'POST') {
      const session = getSession(req, res, false);
      if (!session?.level2) return sendJson(res, 401, { error: 'level 2 required' });
      const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || 'unknown';
      if (rateLimited(`hash:${ip}`)) return sendJson(res, 429, { error: 'too many attempts' });
      const body = await readJsonBody(req, 4096);
      const password = String(body.password || '');
      if (!password || password.length > 256) return sendJson(res, 400, { error: 'invalid password' });
      return sendJson(res, 200, { hash: generateScryptHash(password) });
    }

    if (pathname === '/api/vault' && req.method === 'GET') {
      const session = getSession(req, res, false);
      if (!session?.level2) return sendJson(res, 401, { error: 'level 2 required' });
      return sendJson(res, 200, { songs: rawSongs });
    }

    if (pathname === '/api/vault' && req.method === 'POST') {
      const session = getSession(req, res, false);
      if (!session?.level2) return sendJson(res, 401, { error: 'level 2 required' });
      const body = await readJsonBody(req);
      const songs = Array.isArray(body) ? body : body.songs;
      if (!Array.isArray(songs)) return sendJson(res, 400, { error: 'songs must be an array' });
      const tmp = `${RAW_JSON}.tmp`;
      await fsp.writeFile(tmp, JSON.stringify(songs, null, 2) + '\n', 'utf8');
      await fsp.rename(tmp, RAW_JSON);
      loadSongs();
      return sendJson(res, 200, { ok: true, count: songs.length });
    }

    const mediaMatch = /^\/api\/media\/(\d+)\.(\d{13})\.([a-f0-9]{24})\/(audio|lrc|cover)$/.exec(pathname);
    if (mediaMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      const session = getSession(req, res, false);
      if (!session) return sendJson(res, 401, { error: 'session required' });
      const [, indexStr, expStr, token, kind] = mediaMatch;
      if (!PROXY_KINDS.has(kind)) return sendJson(res, 404, { error: 'media not found' });
      const index = Number(indexStr);
      const exp = Number(expStr);
      if (!Number.isInteger(index) || index < 0 || index >= rawSongs.length) return sendJson(res, 404, { error: 'media not found' });
      if (exp < Date.now() - 30 * 1000) return sendJson(res, 403, { error: 'media link expired' });
      const song = rawSongs[index];
      if (!safeEqualHex(token, mediaToken(session.sid, index, song, exp))) return sendJson(res, 403, { error: 'invalid media link' });
      if (!isMediaRequestAllowed(req, kind)) return sendJson(res, 403, { error: 'direct access denied' });
      const realUrl = song?.[kind === 'audio' ? 'url' : kind];
      if (typeof realUrl !== 'string' || !realUrl) return sendJson(res, 404, { error: 'media not found' });
      if (isHidden(song) && !session.level1) return sendJson(res, 403, { error: 'locked' });
      return proxyMedia(req, res, realUrl, kind);
    }

    if (pathname.startsWith('/api/')) return sendJson(res, 404, { error: 'not found' });

    if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'method not allowed' });
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const target = path.resolve(DIST, rel);
    if (!target.startsWith(DIST + path.sep) && target !== path.join(DIST, 'index.html')) return sendJson(res, 403, { error: 'forbidden' });
    const forbidden = /(^|[\/])(songs\.raw\.json|constants\.ts|songVault\.ts|security\.ts|@vite|\.env|server|node_modules|scripts)([\/]|$)/i;
    if (forbidden.test(rel)) return sendJson(res, 404, { error: 'not found' });

    let file = target;
    try { const st = await fsp.stat(file); if (st.isDirectory()) file = path.join(file, 'index.html'); }
    catch { file = path.join(DIST, 'index.html'); }
    let data;
    try { data = await fsp.readFile(file); }
    catch { return sendJson(res, 404, { error: 'build missing, run npm run build' }); }
    const ext = path.extname(file).toLowerCase();
    const isHashedAsset = rel.startsWith('assets/') && /-[A-Za-z0-9_-]{8}\./.test(rel);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': isHashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Content-Length': data.length,
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch (err) {
    if (!res.headersSent) sendJson(res, 500, { error: 'internal error' });
    else res.end();
    console.error('[request error]', pathname, err.message);
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Revelation Music server listening on 0.0.0.0:${PORT} (${rawSongs.length} songs)`);
});
