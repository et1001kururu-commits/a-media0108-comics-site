import {
  verifyAdminPassword,
  createSessionToken,
  getSessionFromRequest,
  buildSessionCookieHeader,
  buildClearSessionCookieHeader
} from '../_lib/auth.js';

function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      return JSON.parse(req.body);
    } catch {
      return null;
    }
  }
  return {};
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  if (req.method === 'GET') {
    const session = getSessionFromRequest(req);
    res.status(200).json({
      ok: true,
      authenticated: Boolean(session && session.role === 'admin'),
      user: session ? { sub: session.sub, role: session.role, exp: session.exp } : null
    });
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method Not Allowed' });
    return;
  }

  const body = readJsonBody(req);
  if (!body) {
    res.status(400).json({ ok: false, error: '無效的 JSON 請求內容' });
    return;
  }

  const action = String(body.action || 'login').toLowerCase();

  if (action === 'logout') {
    res.setHeader('Set-Cookie', buildClearSessionCookieHeader());
    res.status(200).json({ ok: true, authenticated: false });
    return;
  }

  const password = typeof body.password === 'string' ? body.password : '';
  if (!verifyAdminPassword(password)) {
    res.status(401).json({
      ok: false,
      code: 'INVALID_CREDENTIALS',
      error: '管理員密碼錯誤，請重新輸入'
    });
    return;
  }

  try {
    const token = createSessionToken('admin');
    res.setHeader('Set-Cookie', buildSessionCookieHeader(token));
    res.status(200).json({
      ok: true,
      authenticated: true,
      user: {
        sub: 'mello_author',
        role: 'admin'
      }
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err?.message || '建立登入工作階段失敗'
    });
  }
}

export async function onRequest(context) {
  Object.assign(process.env, context.env || {});
  const url = new URL(context.request.url);
  let body = {};
  if (context.request.method !== 'GET') {
    try { body = await context.request.json(); } catch { body = {}; }
  }
  const req = {
    method: context.request.method,
    query: Object.fromEntries(url.searchParams),
    body,
    headers: { cookie: context.request.headers.get('Cookie') || '' }
  };
  let status = 200;
  const headers = {};
  let payload = null;
  const res = {
    setHeader(k, v) { headers[k] = v; },
    status(code) { status = code; return this; },
    json(obj) { payload = obj; return this; }
  };
  await handler(req, res);
  return new Response(JSON.stringify(payload ?? { ok: true }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers }
  });
}
