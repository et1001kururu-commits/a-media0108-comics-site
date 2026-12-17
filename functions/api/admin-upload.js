import { requireAdminAuth } from '../_lib/auth.js';
import { uploadImageToMediaStore } from '../_lib/media.js';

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

  const session = requireAdminAuth(req, res);
  if (!session) return;

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method Not Allowed' });
    return;
  }

  const body = readJsonBody(req);
  if (!body) {
    res.status(400).json({ ok: false, error: '無效的 JSON 請求內容' });
    return;
  }

  const base64Data = typeof body.base64Data === 'string' ? body.base64Data : '';
  if (!base64Data) {
    res.status(400).json({ ok: false, error: '缺少 base64Data 圖片資料' });
    return;
  }

  const rawPart = base64Data.includes(',') ? base64Data.split(',').pop() : base64Data;
  const approxBytes = Math.floor((rawPart.length * 3) / 4);
  const maxBytes = 6 * 1024 * 1024;
  if (approxBytes > maxBytes) {
    res.status(413).json({
      ok: false,
      error: '單張圖片壓縮後仍超過 6MB 上限，請調降尺寸或品質後重試'
    });
    return;
  }

  try {
    const uploaded = await uploadImageToMediaStore({
      base64Data,
      fileName: typeof body.fileName === 'string' ? body.fileName : 'page.webp',
      scope: typeof body.scope === 'string' ? body.scope : 'comics',
      workId: typeof body.workId === 'string' ? body.workId : 'misc',
      chapterId: typeof body.chapterId === 'string' ? body.chapterId : '',
      commitMessage: typeof body.commitMessage === 'string' ? body.commitMessage : ''
    });

    res.status(200).json({
      ok: true,
      url: uploaded.url,
      cdn_url: uploaded.cdn_url,
      raw_url: uploaded.raw_url,
      path: uploaded.path,
      provider: uploaded.provider,
      width: body.width ?? null,
      height: body.height ?? null,
      pageIndex: body.pageIndex ?? null
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err?.message || '圖片上傳至圖床失敗'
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
