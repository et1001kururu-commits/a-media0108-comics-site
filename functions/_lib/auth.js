import crypto from 'node:crypto';

const COOKIE_NAME = 'mello_press_session';
const DEFAULT_TTL_SECONDS = 60 * 60 * 24 * 7;

function getSessionSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('SESSION_SECRET 環境變數未設定或長度不足');
  }
  return secret;
}

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlDecode(str) {
  const normalized = String(str).replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  return Buffer.from(padded, 'base64').toString('utf8');
}

function signPayload(encodedPayload, secret) {
  return base64UrlEncode(
    crypto.createHmac('sha256', secret).update(encodedPayload).digest()
  );
}

export function verifyAdminPassword(password) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || typeof password !== 'string') {
    return false;
  }
  const a = Buffer.from(password, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

export function createSessionToken(role = 'admin', ttlSeconds = DEFAULT_TTL_SECONDS) {
  const secret = getSessionSecret();
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub: 'mello_author',
    role,
    iat: now,
    exp: now + ttlSeconds
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = signPayload(encodedPayload, secret);
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string') {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [encodedPayload, signature] = parts;
  let secret;
  try {
    secret = getSessionSecret();
  } catch {
    return null;
  }
  const expectedSig = signPayload(encodedPayload, secret);
  const sigBufA = Buffer.from(signature, 'utf8');
  const sigBufB = Buffer.from(expectedSig, 'utf8');
  if (sigBufA.length !== sigBufB.length || !crypto.timingSafeEqual(sigBufA, sigBufB)) {
    return null;
  }
  try {
    const parsed = JSON.parse(base64UrlDecode(encodedPayload));
    const now = Math.floor(Date.now() / 1000);
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp <= now) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(req) {
  const header = req?.headers?.cookie || '';
  const map = {};
  if (!header) return map;
  for (const pair of header.split(';')) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    map[key] = decodeURIComponent(val);
  }
  return map;
}

export function getSessionFromRequest(req) {
  const cookies = parseCookies(req);
  const rawToken = cookies[COOKIE_NAME];
  return verifySessionToken(rawToken);
}

export function requireAdminAuth(req, res) {
  const session = getSessionFromRequest(req);
  if (!session || session.role !== 'admin') {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.status(401).json({
      ok: false,
      code: 'UNAUTHORIZED',
      message: '管理員登入已失效或尚未登入，請重新登入後再操作'
    });
    return null;
  }
  return session;
}

export function buildSessionCookieHeader(token, maxAgeSeconds = DEFAULT_TTL_SECONDS) {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  const attrs = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${maxAgeSeconds}`
  ];
  if (isProd) {
    attrs.push('Secure');
  }
  return attrs.join('; ');
}

export function buildClearSessionCookieHeader() {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  const attrs = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    'Max-Age=0'
  ];
  if (isProd) {
    attrs.push('Secure');
  }
  return attrs.join('; ');
}

export function evaluateContentAccess(context = {}) {
  const {
    work = null,
    chapter = null,
    user = null
  } = context;

  const accessMode = String(work?.access_type || work?.pay_type || 'free').toLowerCase();
  const previewCount = Number(work?.preview_chapters || 0);
  const chapterNum = Number(chapter?.chapter_num || 0);

  return {
    allowed: true,
    reason: 'mvp_open_access',
    accessMode,
    previewCount,
    chapterNum,
    isAuthenticated: Boolean(user)
  };
}
