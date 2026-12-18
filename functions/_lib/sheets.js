export const SHEET_SCHEMAS = {
  works: ['work_id', 'title', 'subtitle', 'type', 'default_mode', 'cover_url', 'summary', 'status', 'sort_order', 'updated_at', 'access_type', 'price', 'preview_chapters', 'creator_id', 'layout_preset', 'chapter_order'],
  chapters: ['chapter_id', 'work_id', 'chapter_num', 'title', 'cover_url', 'page_count', 'status', 'published_at', 'author_note', 'content_text', 'access_type', 'price', 'unit'],
  pages: ['page_id', 'chapter_id', 'page_num', 'image_url', 'width', 'height', 'alt_text'],
  shorts: ['short_id', 'title', 'body', 'image_url', 'work_id', 'tags', 'status', 'created_at'],
  columns: ['column_id', 'title', 'subtitle', 'body', 'cover_url', 'status', 'published_at'],
  shop_items: ['item_id', 'title', 'subtitle', 'price_label', 'image_url', 'external_url', 'badge', 'status', 'sort_order'],
  ad_boards: ['ad_id', 'title', 'image_url', 'target_url', 'sponsor_name', 'status', 'sort_order', 'updated_at'],
  tasks: ['task_id', 'title', 'budget_label', 'status', 'owner_role', 'summary', 'contact_url', 'created_at'],
  settings: ['key', 'value', 'note'],
};

export const DEFAULT_SETTINGS = [
  ['site_title', 'A_MEDIA0108', '網站主標題'],
  ['site_subtitle', '漫畫、短篇、專欄與創作實驗室', '網站副標題'],
  ['default_theme', 'dark', '預設主題：dark 或 light'],
  ['accent_color', '#e5a93c', '主色調 HEX'],
  ['font_preset', 'sans-serif', '字體預設：sans-serif 或 serif'],
  ['announcement', '', '全站公告文字，留空則隱藏'],
  ['nav_links', JSON.stringify([
    { label: '首頁', path: '/', enabled: true },
    { label: '作品館', path: '/work', enabled: true },
    { label: '廣告牆', path: '/ads', enabled: true },
    { label: '賣場', path: '/shop', enabled: true },
    { label: '會員', path: '/member', enabled: false }
  ]), '導覽列設定 JSON'],
  ['cache_version', '1', '發布快取版本號']
];

function getGasConfig() {
  return {
    url: process.env.GAS_WEB_APP_URL || '',
    secret: process.env.GAS_SHARED_SECRET || ''
  };
}

async function parseGasResponse(res) {
  const status = res.status;
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(`GAS 回應非法 JSON (HTTP ${status})：${text.slice(0, 300)}`);
  }
  if (!res.ok || data?.ok === false) {
    throw new Error(data?.error || data?.message || `GAS 請求失敗 (HTTP ${status})`);
  }
  return data?.data !== undefined ? data.data : data;
}

async function callGasGet(action, params = {}) {
  const { url, secret } = getGasConfig();
  if (!url) throw new Error('缺少 GAS_WEB_APP_URL 環境變數');
  const target = new URL(url);
  target.searchParams.set('secret', secret);
  target.searchParams.set('action', action);
  for (const [key, value] of Object.entries(params || {})) {
    if (value !== undefined && value !== null && value !== '') {
      target.searchParams.set(key, String(value));
    }
  }
  const res = await fetch(target.toString(), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    redirect: 'follow',
    cache: 'no-store',
  });
  return parseGasResponse(res);
}

async function callGasPost(action, payload = {}) {
  const { url, secret } = getGasConfig();
  if (!url) throw new Error('缺少 GAS_WEB_APP_URL 環境變數');
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ secret, action, ...payload }),
    redirect: 'follow',
    cache: 'no-store',
  });
  return parseGasResponse(res);
}

export async function ensureSheetSchema() {
  return callGasPost('ensure_schema');
}

export async function readSheetRows(sheetName) {
  const data = await callGasGet('read_rows', { sheet: sheetName });
  if (Array.isArray(data)) return data;
  return Array.isArray(data?.rows) ? data.rows : [];
}

export async function appendSheetRow(sheetName, rowObj) {
  return callGasPost('append_row', { sheet: sheetName, row: rowObj });
}

export async function appendSheetRowsBatch(sheetName, rowObjs) {
  if (!Array.isArray(rowObjs) || rowObjs.length === 0) return { insertedCount: 0 };
  return callGasPost('append_rows_batch', { sheet: sheetName, rows: rowObjs });
}

export async function updateSheetRowByKey(sheetName, keyColumn, keyValue, patchObj) {
  const data = await callGasPost('update_row', {
    sheet: sheetName, keyColumn, keyValue: String(keyValue ?? ''), patch: patchObj,
  });
  if (typeof data === 'boolean') return data;
  return Boolean(data?.updated ?? data?.success ?? false);
}

export async function deleteSheetRowByKey(sheetName, keyColumn, keyValue) {
  const data = await callGasPost('delete_row', {
    sheet: sheetName, keyColumn, keyValue: String(keyValue ?? ''),
  });
  if (typeof data === 'boolean') return data;
  return Boolean(data?.deleted ?? data?.success ?? false);
}

export async function deleteSheetRowsByFilter(sheetName, filterOrPredicate) {
  if (typeof filterOrPredicate === 'function') {
    const rows = await readSheetRows(sheetName);
    const headers = SHEET_SCHEMAS[sheetName] || [];
    const matched = rows.filter((row) => {
      try { return !!filterOrPredicate(row); } catch { return false; }
    });
    if (matched.length === 0) return 0;
    const idCol = headers[0];
    const ids = matched.map((r) => String(r[idCol]));
    const data = await callGasPost('delete_rows_by_filter', {
      sheet: sheetName,
      filter: { column: idCol, in: ids }
    });
    return Number(data?.deletedCount || ids.length);
  }
  const filterSpec = filterOrPredicate && typeof filterOrPredicate === 'object' ? filterOrPredicate : {};
  const data = await callGasPost('delete_rows_by_filter', {
    sheet: sheetName,
    filter: filterSpec
  });
  return Number(data?.deletedCount || 0);
}

export async function getSettingsMap() {
  const data = await callGasGet('get_settings_map');
  if (data?.settings && typeof data.settings === 'object') return data.settings;
  if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  const rows = Array.isArray(data?.rows) ? data.rows : [];
  const map = {};
  for (const r of rows) {
    if (r && r.key) map[r.key] = r.value;
  }
  return map;
}

export async function upsertSetting(key, value, note = '') {
  return callGasPost('upsert_setting', {
    key: String(key ?? ''),
    value: value !== undefined && value !== null ? String(value) : '',
    note: String(note ?? '')
  });
}

export function rowsToObjects(headers, rows) {
  return (rows || []).map((row, idx) => {
    const obj = { _rowIndex: idx + 2 };
    (headers || []).forEach((col, cIdx) => {
      obj[col] = row[cIdx] !== undefined ? String(row[cIdx]) : '';
    });
    return obj;
  });
}
