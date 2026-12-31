import crypto from 'node:crypto';

// 统一的 scrypt 参数上限，防止异常哈希参数造成过大内存/CPU 消耗
export const SCRYPT_LIMITS = { N: 16384, r: 8, p: 1, maxN: 65536, maxR: 8, maxP: 2, maxKeyLen: 128 };

const HEX_ONLY = /^[0-9a-fA-F]+$/;
const B64_ONLY = /^[A-Za-z0-9+/_-]+={0,2}$/;

export function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || a.length % 2 !== 0) return false;
  try { return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex')); }
  catch { return false; }
}

function isEvenHex(s) {
  return typeof s === 'string' && s.length >= 2 && s.length % 2 === 0 && HEX_ONLY.test(s);
}

function decodeBase64(s) {
  if (typeof s !== 'string' || !B64_ONLY.test(s)) return null;
  let b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const buf = Buffer.from(b64, 'base64');
  return buf.length > 0 && buf.toString('base64').replace(/=+$/, '') === b64.replace(/=+$/, '') ? buf : null;
}

function validCost({ N, r, p }) {
  return Number.isInteger(N) && Number.isInteger(r) && Number.isInteger(p)
    && N >= 2 && N <= SCRYPT_LIMITS.maxN && (N & (N - 1)) === 0
    && r >= 1 && r <= SCRYPT_LIMITS.maxR
    && p >= 1 && p <= SCRYPT_LIMITS.maxP;
}

function derive(password, salt, keylen, { N, r, p }) {
  return crypto.scryptSync(password, salt, keylen, { N, r, p, maxmem: 128 * N * r + 16 * 1024 * 1024 }).toString('hex');
}

// 生成规范格式的 scrypt 哈希：$scrypt$<16字节随机hex盐(当字符串)> $<64字节hex>
// 与历史脚本完全兼容（总长 169；1Panel/docker-compose 配置时每个 $ 需写 $$）
export function generateScryptHash(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hex = derive(password, salt, 64, { N: SCRYPT_LIMITS.N, r: SCRYPT_LIMITS.r, p: SCRYPT_LIMITS.p });
  return `$scrypt$${salt}$${hex}`;
}

function parsePhcParams(str) {
  const opts = { N: SCRYPT_LIMITS.N, r: SCRYPT_LIMITS.r, p: SCRYPT_LIMITS.p };
  let hasN = false, hasLn = false;
  for (const part of String(str || '').split(',')) {
    const eq = part.indexOf('=');
    if (eq < 1) return null;
    const key = part.slice(0, eq).trim();
    const value = Number(part.slice(eq + 1).trim());
    if (key === 'N') { opts.N = value; hasN = true; }
    else if (key === 'ln') { opts.N = 2 ** value; hasLn = true; }
    else if (key === 'r') opts.r = value;
    else if (key === 'p') opts.p = value;
    else return null;
  }
  if (hasN && hasLn && !validCost(opts)) return null;
  return validCost(opts) ? opts : null;
}

// 收集所有兼容格式的候选 (salt, keylen, N/r/p)，恒定时间比对全部候选
function collectCandidates(storedHash, add) {
  const DEFAULT_COST = { N: SCRYPT_LIMITS.N, r: SCRYPT_LIMITS.r, p: SCRYPT_LIMITS.p };
  const parts = storedHash.split('$');

  // 1) 规范/历史格式：$scrypt$<salt>$<hex>
  //    salt 既可能是字符串（本仓库脚本生成），也可能是十六进制盐值（在线工具生成），两种都尝试
  if (parts.length === 4 && parts[0] === '' && parts[1] === 'scrypt') {
    const [, , salt, hex] = parts;
    if (salt) add(salt, hex, DEFAULT_COST);
    if (isEvenHex(salt) && salt.length >= 16) add(Buffer.from(salt, 'hex'), hex, DEFAULT_COST);
  }

  // 2) PHC 格式：$scrypt$N=16384,r=8,p=1$<base64salt>$<base64hash>（也支持 ln=14）
  if (parts.length === 5 && parts[0] === '' && parts[1] === 'scrypt') {
    const opts = parsePhcParams(parts[2]);
    const saltBuf = decodeBase64(parts[3]);
    const hashBuf = decodeBase64(parts[4]);
    if (opts && saltBuf && hashBuf) add(saltBuf, hashBuf.toString('hex'), opts);
  }

  // 3) passlib / Django 格式：[ $ ]scrypt$<N>$<r>$<p>$<base64salt>$<base64hash>
  const pl = parts[0] === '' ? parts.slice(1) : parts;
  if (pl.length === 6 && pl[0] === 'scrypt') {
    const opts = { N: Number(pl[1]), r: Number(pl[2]), p: Number(pl[3]) };
    const saltBuf = decodeBase64(pl[4]);
    const hashBuf = decodeBase64(pl[5]);
    if (validCost(opts) && saltBuf && hashBuf) add(saltBuf, hashBuf.toString('hex'), opts);
  }

  // 4) 十六进制盐值:十六进制哈希（部分在线工具的输出格式）
  if (!storedHash.includes('$') && storedHash.includes(':')) {
    const [salt, hex] = storedHash.split(':');
    if (isEvenHex(salt) && salt.length >= 16) add(Buffer.from(salt, 'hex'), hex, DEFAULT_COST);
  }
}

export function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || typeof storedHash !== 'string' || !storedHash) return false;
  const candidates = [];
  const add = (salt, hex, opts) => {
    if (!salt || typeof hex !== 'string' || hex.length % 2 !== 0 || !HEX_ONLY.test(hex)) return;
    const keylen = hex.length / 2;
    if (keylen < 1 || keylen > SCRYPT_LIMITS.maxKeyLen || !validCost(opts)) return;
    candidates.push({ salt, hex: hex.toLowerCase(), keylen, opts });
  };
  collectCandidates(storedHash, add);
  let matched = false;
  for (const c of candidates) {
    if (safeEqualHex(derive(password, c.salt, c.keylen, c.opts), c.hex)) matched = true;
  }
  // 兼容旧版 64 位 SHA-256 哈希
  if (!matched && /^[0-9a-fA-F]{64}$/.test(storedHash)) {
    return safeEqualHex(crypto.createHash('sha256').update(password, 'utf8').digest('hex'), storedHash.toLowerCase());
  }
  return matched;
}
