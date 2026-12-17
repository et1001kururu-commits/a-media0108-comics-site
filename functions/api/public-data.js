import { readSheetRows, getSettingsMap } from '../_lib/sheets.js';
import { evaluateContentAccess } from '../_lib/auth.js';

function sortByNumAsc(a, b, key) {
  const na = Number(a[key]);
  const nb = Number(b[key]);
  if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) {
    return na - nb;
  }
  return String(a[key] || '').localeCompare(String(b[key] || ''));
}

function parseNavLinks(raw) {
  if (!raw) {
    return [
      { label: '首頁', path: '/', enabled: true },
      { label: '作品館', path: '/work', enabled: true },
      { label: '廣告牆', path: '/ads', enabled: true },
      { label: '賣場', path: '/shop', enabled: true },
      { label: '會員', path: '/member', enabled: false }
    ];
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=86400');

  if (req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method Not Allowed' });
    return;
  }

  try {
    const scope = String(req.query?.scope || 'all').toLowerCase();
    const workId = String(req.query?.workId || '').trim();
    const chapterId = String(req.query?.chapterId || '').trim();

    const settingsMap = await getSettingsMap();
    const cacheVersion = settingsMap.cache_version || '1';
    const settings = {
      site_title: settingsMap.site_title || 'A_MEDIA0108 個人出版工坊',
      site_subtitle: settingsMap.site_subtitle || '漫畫、短篇、專欄與創作實驗室',
      default_theme: settingsMap.default_theme || 'dark',
      accent_color: settingsMap.accent_color || '#e5a93c',
      font_preset: settingsMap.font_preset || 'sans-serif',
      announcement: settingsMap.announcement || '',
      nav_links: parseNavLinks(settingsMap.nav_links),
      cache_version: cacheVersion
    };

    if (scope === 'settings') {
      res.status(200).json({ ok: true, cacheVersion, settings });
      return;
    }

    const [worksRaw, chaptersRaw, shortsRaw, columnsRaw, shopRaw, adsRaw, tasksRaw] = await Promise.all([
      readSheetRows('works'),
      readSheetRows('chapters'),
      readSheetRows('shorts'),
      readSheetRows('columns'),
      readSheetRows('shop_items'),
      readSheetRows('ad_boards'),
      readSheetRows('tasks')
    ]);

    const publishedWorks = worksRaw
      .filter((w) => String(w.status || '').toLowerCase() !== 'hidden' && String(w.status || '').toLowerCase() !== 'draft')
      .sort((a, b) => sortByNumAsc(a, b, 'sort_order'));

    const workMap = new Map(publishedWorks.map((w) => [w.work_id, w]));

    const publishedChapters = chaptersRaw
      .filter((c) => {
        const st = String(c.status || '').toLowerCase();
        return st === 'published' && workMap.has(c.work_id);
      })
      .sort((a, b) => sortByNumAsc(a, b, 'chapter_num'));

    if (scope === 'chapter' && chapterId) {
      const chapter = publishedChapters.find((c) => c.chapter_id === chapterId);
      if (!chapter) {
        res.status(404).json({ ok: false, error: '找不到該章節或尚未發布' });
        return;
      }
      const work = workMap.get(chapter.work_id) || null;
      const access = evaluateContentAccess({ work, chapter, user: null });
      const siblingChapters = publishedChapters.filter((c) => c.work_id === chapter.work_id);
      const currentIdx = siblingChapters.findIndex((c) => c.chapter_id === chapter.chapter_id);
      const prevChapter = currentIdx > 0 ? siblingChapters[currentIdx - 1] : null;
      const nextChapter = currentIdx >= 0 && currentIdx < siblingChapters.length - 1 ? siblingChapters[currentIdx + 1] : null;

      let pages = [];
      if (String(work?.type || '').toLowerCase() !== 'novel') {
        const pagesRaw = await readSheetRows('pages');
        pages = pagesRaw
          .filter((p) => p.chapter_id === chapter.chapter_id)
          .sort((a, b) => sortByNumAsc(a, b, 'page_num'));
      }

      res.status(200).json({
        ok: true,
        cacheVersion,
        work,
        chapter,
        pages,
        access,
        prevChapter,
        nextChapter
      });
      return;
    }

    const latestChapters = [...publishedChapters]
      .sort((a, b) => String(b.published_at || '').localeCompare(String(a.published_at || '')))
      .slice(0, 12)
      .map((c) => {
        const w = workMap.get(c.work_id);
        return {
          ...c,
          work_title: w?.title || '',
          work_type: w?.type || 'manga',
          work_cover: w?.cover_url || ''
        };
      });

    const filteredChapters = workId
      ? publishedChapters.filter((c) => c.work_id === workId)
      : publishedChapters;

    const shorts = shortsRaw
      .filter((s) => String(s.status || '').toLowerCase() === 'published')
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

    const columns = columnsRaw
      .filter((col) => String(col.status || '').toLowerCase() === 'published')
      .sort((a, b) => String(b.published_at || '').localeCompare(String(a.published_at || '')));

    const shopItems = shopRaw
      .filter((item) => String(item.status || '').toLowerCase() !== 'hidden')
      .sort((a, b) => sortByNumAsc(a, b, 'sort_order'));

    const adBoards = adsRaw
      .filter((ad) => String(ad.status || '').toLowerCase() === 'active')
      .sort((a, b) => sortByNumAsc(a, b, 'sort_order'));

    const tasks = tasksRaw
      .filter((t) => String(t.status || '').toLowerCase() !== 'hidden');

    res.status(200).json({
      ok: true,
      cacheVersion,
      settings,
      works: publishedWorks,
      chapters: filteredChapters,
      latestChapters,
      shorts,
      columns,
      shopItems,
      adBoards,
      tasks
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err?.message || '讀取公開資料時發生錯誤'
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
