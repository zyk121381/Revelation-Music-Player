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
// 无感轮换：签发只用 SECRETS[0]（当前密钥），验签依次尝试当前与历史密钥（逗号分隔，可填多个）
const SECRETS = [...new Set([
  SESSION_SECRET,
  ...(process.env.SESSION_SECRET_PREVIOUS || '').split(',').map(s => s.trim()).filter(Boolean),
])];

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
  return signHmac(mediaPayload(sid, index, song, exp), 24);
}

function mediaPayload(sid, index, song, exp) {
  return `media:${VAULT_SALT}:${sid}:${index}:${song.name || ''}:${exp}`;
}

// 用当前密钥签发定长 HMAC；验签走密钥环并做恒定时间比对，返回命中的密钥下标（-1 表示未命中）
function signHmac(data, length) {
  return crypto.createHmac('sha256', SECRETS[0]).update(data).digest('hex').slice(0, length);
}

function verifyHmacKeyIndex(data, signature, length) {
  if (typeof signature !== 'string' || signature.length !== length || !/^[0-9a-f]+$/i.test(signature)) return -1;
  const sig = signature.toLowerCase();
  let matched = -1;
  for (let i = 0; i < SECRETS.length; i++) {
    const candidate = crypto.createHmac('sha256', SECRETS[i]).update(data).digest('hex').slice(0, length);
    if (safeEqualHex(candidate, sig)) matched = i;
  }
  return matched;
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

const SESSION_TTL = 12 * 60 * 60 * 1000;
// 活动滑动续期 + 过期宽限，确保长时间听歌时切换下一首不会因会话过期而中断
const SESSION_GRACE = 24 * 60 * 60 * 1000;
const SESSION_MAX_LIFETIME = 7 * 24 * 60 * 60 * 1000;
const SESSION_COOKIE = 'rm_sid';
const attempts = new Map();

function getCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

// 无状态签名 Cookie：rm_sid = base64url(JSON{sid,iat,level1,level2,exp,mediaExp}) + '.' + HMAC(currentSecret)
// 容器重建 / 环境变量变更不再清空会话；解锁或重新锁定后需重新签发以更新 level 标志
function setSessionCookie(res, s) {
  const payload = Buffer.from(JSON.stringify({
    sid: s.sid, iat: s.iat, level1: !!s.level1, level2: !!s.level2, exp: s.exp, mediaExp: s.mediaExp,
  })).toString('base64url');
  const value = `${payload}.${signHmac(payload, 64)}`;
  const attrs = [
    `${SESSION_COOKIE}=${value}`,
    'Path=/', 'HttpOnly', 'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor((s.exp - Date.now()) / 1000))}`,
  ];
  if (COOKIE_SECURE) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(res) {
  const attrs = [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (COOKIE_SECURE) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function parseSessionCookie(value) {
  if (typeof value !== 'string') return null;
  const dot = value.lastIndexOf('.');
  if (dot <= 0 || dot === value.length - 1) return null;
  const payload = value.slice(0, dot);
  const keyIndex = verifyHmacKeyIndex(payload, value.slice(dot + 1), 64);
  if (keyIndex < 0) return null;
  let data;
  try { data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); }
  catch { return null; }
  if (!data || typeof data.sid !== 'string' || !data.sid
      || !Number.isFinite(data.exp) || !Number.isFinite(data.mediaExp)) return null;
  return {
    session: {
      sid: data.sid,
      iat: Number.isFinite(data.iat) ? data.iat : data.exp - SESSION_TTL,
      level1: data.level1 === true,
      level2: data.level2 === true,
      exp: data.exp,
      mediaExp: data.mediaExp,
    },
    rotated: keyIndex > 0,
  };
}

function getSession(req, res, createIfMissing = false) {
  const parsed = parseSessionCookie(getCookies(req)[SESSION_COOKIE]);
  const now = Date.now();
  if (parsed) {
    const s = parsed.session;
    const hardDeadline = s.iat + SESSION_MAX_LIFETIME;
    // 仅在剩余不足半程、已过期（宽限期内）或旧密钥签发时才重签 Cookie：
    // 播放期间大量音频 Range 请求不会每次都下发 Set-Cookie；续期保留 sid 与解锁状态，
    // 避免长时间听歌切歌时旧媒体链接验不过。
    if (now < hardDeadline && s.exp + SESSION_GRACE > now) {
      const remainingBefore = s.exp - now;
      const nearExpiry = remainingBefore < SESSION_TTL / 2;
      if ((parsed.rotated || nearExpiry) && res && !res.headersSent) {
        if (nearExpiry) {
          const nextExp = Math.min(now + SESSION_TTL, hardDeadline);
          s.exp = Math.max(s.exp, nextExp);
          s.mediaExp = Math.max(s.mediaExp, nextExp);
        }
        setSessionCookie(res, s);
      }
      return s;
    }
    if (res && !res.headersSent) clearSessionCookie(res);
  }
  if (!createIfMissing) return null;
  const session = { sid: crypto.randomBytes(32).toString('hex'), iat: now, level1: false, level2: false, exp: now + SESSION_TTL, mediaExp: now + SESSION_TTL };
  if (res) setSessionCookie(res, session);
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
        // 仅清除解锁权限，保留同一会话与媒体令牌有效期：重新锁定隐藏歌曲时
        // 可见歌曲的代理地址不变，不会导致正在播放的音频被重新加载。
        const session = getSession(req, res, false);
        if (session) {
          session.level1 = false; session.level2 = false;
          setSessionCookie(res, session);
        }
        return sendJson(res, 200, { ok: true, level1: false, level2: false });
      }
      const level = Number(body.level);
      const targetHash = level === 2 ? LEVEL_2_PASSWORD_HASH : LEVEL_1_PASSWORD_HASH;
      if (!verifyPassword(String(body.password || ''), targetHash)) return sendJson(res, 401, { error: 'invalid password' });
      const session = getSession(req, res, true);
      if (level === 2) { session.level2 = true; session.level1 = true; }
      else session.level1 = true;
      setSessionCookie(res, session);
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
      // 会话可滑动/宽限续期，页面里先前签发的媒体地址 exp 可能已早于当前时间；
      // 只要 Cookie 仍有效且 HMAC 与同一 sid 匹配就继续放行，避免切歌时断流。
      if (exp > session.mediaExp + 30 * 1000) return sendJson(res, 403, { error: 'media link expired' });
      const song = rawSongs[index];
      if (verifyHmacKeyIndex(mediaPayload(session.sid, index, song, exp), token, 24) < 0) return sendJson(res, 403, { error: 'invalid media link' });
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
