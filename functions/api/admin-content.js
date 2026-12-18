import { requireAdminAuth } from '../_lib/auth.js';
import {
  SHEET_SCHEMAS,
  ensureSheetSchema,
  readSheetRows,
  appendSheetRow,
  appendSheetRowsBatch,
  updateSheetRowByKey,
  deleteSheetRowByKey,
  deleteSheetRowsByFilter,
  getSettingsMap,
  upsertSetting
} from '../_lib/sheets.js';

const ENTITY_CONFIG = {
  works: { sheet: 'works', idKey: 'work_id' },
  chapters: { sheet: 'chapters', idKey: 'chapter_id' },
  pages: { sheet: 'pages', idKey: 'page_id' },
  shorts: { sheet: 'shorts', idKey: 'short_id' },
  columns: { sheet: 'columns', idKey: 'column_id' },
  shop_items: { sheet: 'shop_items', idKey: 'item_id' },
  ad_boards: { sheet: 'ad_boards', idKey: 'ad_id' },
  tasks: { sheet: 'tasks', idKey: 'task_id' }
};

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

function nowStamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function makeSlugId(prefix) {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

async function bumpCacheVersion() {
  const settings = await getSettingsMap();
  const current = Number(settings.cache_version || '1');
  const next = String((Number.isNaN(current) ? 1 : current) + 1);
  await upsertSetting('cache_version', next, '發布快取版本號');
  return next;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const session = requireAdminAuth(req, res);
  if (!session) return;

  try {
    await ensureSheetSchema();

    if (req.method === 'GET') {
      const entity = String(req.query?.entity || 'all');
      if (entity === 'settings') {
        const settings = await getSettingsMap();
        res.status(200).json({ ok: true, settings });
        return;
      }

      if (entity !== 'all' && ENTITY_CONFIG[entity]) {
        const rows = await readSheetRows(ENTITY_CONFIG[entity].sheet);
        res.status(200).json({ ok: true, entity, rows });
        return;
      }

      const [works, chapters, pages, shorts, columns, shopItems, adBoards, tasks, settings] = await Promise.all([
        readSheetRows('works'),
        readSheetRows('chapters'),
        readSheetRows('pages'),
        readSheetRows('shorts'),
        readSheetRows('columns'),
        readSheetRows('shop_items'),
        readSheetRows('ad_boards'),
        readSheetRows('tasks'),
        getSettingsMap()
      ]);

      res.status(200).json({
        ok: true,
        data: {
          works,
          chapters,
          pages,
          shorts,
          columns,
          shop_items: shopItems,
          ad_boards: adBoards,
          tasks,
          settings
        }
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

    const action = String(body.action || '').trim();
    const stamp = nowStamp();

    if (action === 'save_settings') {
      const updates = body.settings && typeof body.settings === 'object' ? body.settings : {};
      for (const [key, value] of Object.entries(updates)) {
        if (!key || key === 'cache_version') continue;
        await upsertSetting(key, typeof value === 'string' ? value : JSON.stringify(value));
      }
      const cacheVersion = await bumpCacheVersion();
      res.status(200).json({ ok: true, cacheVersion });
      return;
    }

    if (action === 'save_chapter_with_pages') {
      const chapterInput = body.chapter || {};
      const pagesInput = Array.isArray(body.pages) ? body.pages : [];
      const workId = String(chapterInput.work_id || '').trim();
      if (!workId) {
        res.status(400).json({ ok: false, error: '缺少所屬作品 work_id' });
        return;
      }

      const chapterId = String(chapterInput.chapter_id || '').trim() || makeSlugId(`${workId}-ch`);
      const existingChapters = await readSheetRows('chapters');
      const exists = existingChapters.some((c) => c.chapter_id === chapterId);

      const chapterRecord = {
        chapter_id: chapterId,
        work_id: workId,
        chapter_num: chapterInput.chapter_num ?? '1',
        title: chapterInput.title || `第 ${chapterInput.chapter_num || 1} 話`,
        cover_url: chapterInput.cover_url || (pagesInput[0]?.image_url || ''),
        page_count: String(pagesInput.length),
        status: chapterInput.status || 'published',
        published_at: chapterInput.published_at || stamp,
        author_note: chapterInput.author_note || '',
        content_text: chapterInput.content_text || '',
        access_type: chapterInput.access_type || 'free',
        price: chapterInput.price ?? '0',
        unit: chapterInput.unit || '話'
      };

      if (exists) {
        await updateSheetRowByKey('chapters', 'chapter_id', chapterId, chapterRecord);
      } else {
        await appendSheetRow('chapters', chapterRecord);
      }

      if (body.replace_pages !== false) {
        await deleteSheetRowsByFilter('pages', (p) => p.chapter_id === chapterId);
        const pageRecords = pagesInput.map((p, idx) => ({
          page_id: p.page_id || `${chapterId}-p${String(idx + 1).padStart(3, '0')}`,
          chapter_id: chapterId,
          page_num: String(p.page_num ?? idx + 1),
          image_url: p.image_url || '',
          width: String(p.width || ''),
          height: String(p.height || ''),
          alt_text: p.alt_text || ''
        }));
        if (pageRecords.length > 0) {
          await appendSheetRowsBatch('pages', pageRecords);
        }
      }

      if (chapterRecord.status === 'published') {
        await updateSheetRowByKey('works', 'work_id', workId, { updated_at: stamp });
      }

      const cacheVersion = await bumpCacheVersion();
      res.status(200).json({
        ok: true,
        chapter_id: chapterId,
        page_count: pagesInput.length,
        cacheVersion
      });
      return;
    }

    if (action === 'batch_reorder') {
      const entity = String(body.entity || '');
      const orders = Array.isArray(body.orders) ? body.orders : [];
      const cfg = ENTITY_CONFIG[entity];
      if (!cfg) {
        res.status(400).json({ ok: false, error: '不支援排序的資料表' });
        return;
      }
      for (const item of orders) {
        if (!item?.id) continue;
        await updateSheetRowByKey(cfg.sheet, cfg.idKey, item.id, {
          sort_order: String(item.sort_order ?? 0),
          updated_at: stamp
        });
      }
      const cacheVersion = await bumpCacheVersion();
      res.status(200).json({ ok: true, cacheVersion });
      return;
    }

    const entity = String(body.entity || '');
    const cfg = ENTITY_CONFIG[entity];
    if (!cfg) {
      res.status(400).json({ ok: false, error: `無效的資料表類型: ${entity}` });
      return;
    }

    const schema = SHEET_SCHEMAS[cfg.sheet];

    if (action === 'upsert') {
      const rawItem = body.item && typeof body.item === 'object' ? body.item : {};
      const recordId = String(rawItem[cfg.idKey] || '').trim() || makeSlugId(cfg.sheet);
      const rows = await readSheetRows(cfg.sheet);
      const existing = rows.find((r) => String(r[cfg.idKey]) === recordId);

      const merged = {};
      for (const col of schema) {
        if (col === cfg.idKey) {
          merged[col] = recordId;
        } else if (Object.prototype.hasOwnProperty.call(rawItem, col)) {
          merged[col] = rawItem[col] !== undefined && rawItem[col] !== null ? String(rawItem[col]) : '';
        } else if (existing && Object.prototype.hasOwnProperty.call(existing, col)) {
          merged[col] = existing[col];
        } else {
          merged[col] = '';
        }
      }

      if (schema.includes('updated_at')) {
        merged.updated_at = stamp;
      }
      if (!existing) {
        if (schema.includes('created_at') && !merged.created_at) {
          merged.created_at = stamp;
        }
        if (schema.includes('published_at') && !merged.published_at) {
          merged.published_at = stamp;
        }
        await appendSheetRow(cfg.sheet, merged);
      } else {
        await updateSheetRowByKey(cfg.sheet, cfg.idKey, recordId, merged);
      }

      const cacheVersion = await bumpCacheVersion();
      res.status(200).json({ ok: true, id: recordId, item: merged, cacheVersion });
      return;
    }

    if (action === 'delete') {
      const id = String(body.id || '').trim();
      if (!id) {
        res.status(400).json({ ok: false, error: '缺少欲刪除的 ID' });
        return;
      }
      if (entity === 'chapters') {
        await deleteSheetRowsByFilter('pages', (p) => p.chapter_id === id);
      }
      const deleted = await deleteSheetRowByKey(cfg.sheet, cfg.idKey, id);
      const cacheVersion = await bumpCacheVersion();
      res.status(200).json({ ok: true, deleted, cacheVersion });
      return;
    }

    res.status(400).json({ ok: false, error: `不支援的操作指令: ${action}` });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err?.message || '後台資料處理失敗'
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
