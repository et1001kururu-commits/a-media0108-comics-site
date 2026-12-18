import {
  getUserPrefs,
  applyVisualPrefs,
  clearCachedPublicData,
  renderSiteHeader,
  renderSiteFooter,
  escapeHtml,
  escapeAttr
} from './store.js';
import { createUploaderController, uploadImageFile } from './admin-uploader.js';


function imageFieldHtml(label, name, value) {
  return `<label class="field-label">${label}</label>
    <div style="display:flex;gap:8px;align-items:center">
      <input type="text" class="input-ctrl" name="${name}" value="${escapeAttr(value || '')}" placeholder="上傳後自動填入，或貼網址" style="flex:1" />
      <label class="btn btn-sm" style="cursor:pointer;white-space:nowrap">上傳圖片<input type="file" accept="image/*" data-upload-for="${name}" hidden /></label>
    </div>`;
}
document.addEventListener('change', async (e) => {
  const input = e.target.closest?.('[data-upload-for]');
  if (!input || !input.files?.[0]) return;
  const target = input.closest('form')?.querySelector(`[name="${input.dataset.uploadFor}"]`);
  try {
    showToast('圖片上傳中，自動轉 WebP');
    const url = await uploadImageFile(input.files[0], 'covers');
    if (target) { target.value = url; target.dispatchEvent(new Event('input', { bubbles: true })); }
    showToast('圖片上傳完成');
  } catch (err) { showToast(err.message || '上傳失敗', true); }
});

const state = {
  authenticated: false,
  activeTab: 'works',
  subEntity: 'shorts',
  data: { works: [], chapters: [], pages: [], shorts: [], columns: [], shop_items: [], ad_boards: [], tasks: [], settings: {} },
  editingWork: null,
  editingChapter: null,
  editingExtra: null,
  editingAd: null,
  uploader: null
};

function showToast(msg, isError = false) {
  const el = document.getElementById('adminToast');
  if (!el) return;
  el.textContent = msg;
  el.style.display = '';
  el.style.borderColor = isError ? 'var(--danger)' : 'var(--border-strong)';
  el.style.color = isError ? 'var(--danger)' : 'var(--text-primary)';
}

async function apiJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.ok === false) {
    throw new Error(json.error || json.message || `請求失敗 (${res.status})`);
  }
  return json;
}

async function checkAuthStatus() {
  try {
    const res = await apiJson('/api/admin-auth', { method: 'GET' });
    return Boolean(res.authenticated);
  } catch {
    return false;
  }
}

async function loadAllAdminData() {
  const res = await apiJson('/api/admin-content?entity=all', { method: 'GET' });
  const d = res.data || {};
  state.data = {
    works: Array.isArray(d.works) ? d.works : [],
    chapters: Array.isArray(d.chapters) ? d.chapters : [],
    pages: Array.isArray(d.pages) ? d.pages : [],
    shorts: Array.isArray(d.shorts) ? d.shorts : [],
    columns: Array.isArray(d.columns) ? d.columns : [],
    shop_items: Array.isArray(d.shop_items) ? d.shop_items : [],
    ad_boards: Array.isArray(d.ad_boards) ? d.ad_boards : [],
    tasks: Array.isArray(d.tasks) ? d.tasks : [],
    settings: d.settings && typeof d.settings === 'object' ? d.settings : {}
  };
  applyVisualPrefs(getUserPrefs(), state.data.settings);
  renderActiveTab();
}

function updatePreview(html) {
  const box = document.getElementById('livePreviewBody');
  if (box) box.innerHTML = html;
}

function renderWorksTab(col) {
  const w = state.editingWork || {
    work_id: '', title: '', subtitle: '', type: 'manga', default_mode: 'rtl',
    cover_url: '', summary: '', status: 'ongoing',
    sort_order: String((state.data.works.length + 1) * 10),
    access_type: 'free', price: '0', preview_chapters: '0', layout_preset: 'standard', chapter_order: 'asc'
  };
  const sortedWorks = [...state.data.works].sort((a, b) => Number(a.sort_order || 999) - Number(b.sort_order || 999));
  const listHtml = sortedWorks.map((item, idx) => `
    <div class="card data-row-card" data-work-id="${escapeAttr(item.work_id)}">
      <div>
        <strong>${escapeHtml(item.title)}</strong>
        <span class="tag" style="margin-left:6px;">${escapeHtml(item.type || 'manga')}</span>
        <span class="tag">${escapeHtml(item.status || 'ongoing')}</span>
        <div style="font-size:12px;color:var(--text-muted);">ID: ${escapeHtml(item.work_id)}・排序: ${escapeHtml(item.sort_order || '0')}</div>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button type="button" class="btn btn-sm btn-ghost btn-move-up" data-idx="${idx}">上移</button>
        <button type="button" class="btn btn-sm btn-ghost btn-move-down" data-idx="${idx}">下移</button>
        <button type="button" class="btn btn-sm btn-ghost btn-edit-work" data-id="${escapeAttr(item.work_id)}">編輯</button>
        <button type="button" class="btn btn-sm btn-danger btn-del-work" data-id="${escapeAttr(item.work_id)}">刪除</button>
      </div>
    </div>
  `).join('');
  col.innerHTML = `
    <div class="card" style="padding:18px;margin-bottom:18px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
        <strong>${state.editingWork ? '編輯作品' : '新增作品'}</strong>
        ${state.editingWork ? '<button type="button" class="btn btn-sm btn-ghost" id="btnCancelWorkEdit">取消編輯</button>' : ''}
      </div>
      <form id="workForm">
        <div class="field-grid">
          <div class="field-group">
            <label class="field-label">作品代號 work_id（英文短碼）</label>
            <input type="text" class="input-ctrl" name="work_id" value="${escapeAttr(w.work_id)}" ${state.editingWork ? 'readonly' : 'required'} placeholder="例如 sogdians" />
          </div>
          <div class="field-group">
            <label class="field-label">作品名稱</label>
            <input type="text" class="input-ctrl" name="title" value="${escapeAttr(w.title)}" required placeholder="例如 粟特人 SOGDIANS" />
          </div>
          <div class="field-group">
            <label class="field-label">作品類型</label>
            <select class="input-ctrl" name="type">
              <option value="manga" ${w.type === 'manga' ? 'selected' : ''}>頁漫 (manga)</option>
              <option value="webtoon" ${w.type === 'webtoon' ? 'selected' : ''}>條漫 (webtoon)</option>
              <option value="novel" ${w.type === 'novel' ? 'selected' : ''}>小說 (novel)</option>
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">預設閱讀方向／模式</label>
            <select class="input-ctrl" name="default_mode">
              <option value="rtl" ${w.default_mode === 'rtl' ? 'selected' : ''}>右翻左 (rtl)</option>
              <option value="ltr" ${w.default_mode === 'ltr' ? 'selected' : ''}>左翻右 (ltr)</option>
              <option value="vertical" ${w.default_mode === 'vertical' ? 'selected' : ''}>直式捲動 (vertical)</option>
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">篇章排序</label>
            <select class="input-ctrl" name="chapter_order">
              <option value="asc" ${w.chapter_order !== 'desc' ? 'selected' : ''}>正序遞增（第一回在最上面）</option>
              <option value="desc" ${w.chapter_order === 'desc' ? 'selected' : ''}>倒序遞減（最新回在最上面）</option>
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">發布狀態</label>
            <select class="input-ctrl" name="status">
              <option value="ongoing" ${w.status === 'ongoing' ? 'selected' : ''}>連載中</option>
              <option value="completed" ${w.status === 'completed' ? 'selected' : ''}>已完結</option>
              <option value="hidden" ${w.status === 'hidden' ? 'selected' : ''}>隱藏／草稿</option>
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">排序權重</label>
            <input type="number" class="input-ctrl" name="sort_order" value="${escapeAttr(w.sort_order)}" />
          </div>
        </div>
        <div class="field-group">
          ${imageFieldHtml('封面圖片', 'cover_url', w.cover_url)}
        </div>
        <div class="field-group">
          <label class="field-label">簡介</label>
          <textarea class="input-ctrl" name="summary">${escapeHtml(w.summary)}</textarea>
        </div>
        <div class="field-grid">
          <div class="field-group">
            <label class="field-label">付費模式（預留）</label>
            <select class="input-ctrl" name="access_type">
              <option value="free" ${w.access_type === 'free' ? 'selected' : ''}>免費 (free)</option>
              <option value="paid" ${w.access_type === 'paid' ? 'selected' : ''}>付費預留 (paid)</option>
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">價格預留</label>
            <input type="text" class="input-ctrl" name="price" value="${escapeAttr(w.price || '0')}" />
          </div>
          <div class="field-group">
            <label class="field-label">試閱話數預留</label>
            <input type="text" class="input-ctrl" name="preview_chapters" value="${escapeAttr(w.preview_chapters || '0')}" />
          </div>
        </div>
        <button type="submit" class="btn btn-primary">儲存作品</button>
      </form>
    </div>
    <div class="card" style="padding:18px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
        <strong>已建立作品排序（上下移後按儲存順序）</strong>
        <button type="button" class="btn btn-sm btn-primary" id="btnSaveWorkOrder">儲存排序</button>
      </div>
      <div id="workOrderList">${listHtml || '<div class="empty-state">尚無作品</div>'}</div>
    </div>
  `;
  const form = col.querySelector('#workForm');
  const syncWorkPreview = () => {
    const fd = new FormData(form);
    updatePreview(`
      <div class="tag tag-accent" style="margin-bottom:8px;">${escapeHtml(fd.get('type'))}・${escapeHtml(fd.get('default_mode'))}</div>
      <h3 style="margin:0 0 6px;">${escapeHtml(fd.get('title') || '未命名作品')}</h3>
      <p style="margin:0;color:var(--text-secondary);font-size:13px;white-space:pre-line;">${escapeHtml(fd.get('summary') || '作品簡介預覽')}</p>
    `);
  };
  syncWorkPreview();
  form.addEventListener('input', syncWorkPreview);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const item = Object.fromEntries(new FormData(form).entries());
    try {
      await apiJson('/api/admin-content', { method: 'POST', body: JSON.stringify({ action: 'upsert', entity: 'works', item }) });
      state.editingWork = null;
      clearCachedPublicData();
      showToast('作品已儲存至試算表');
      await loadAllAdminData();
    } catch (err) { showToast(err.message, true); }
  });
  col.querySelector('#btnCancelWorkEdit')?.addEventListener('click', () => { state.editingWork = null; renderWorksTab(col); });
  col.querySelectorAll('.btn-edit-work').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.editingWork = state.data.works.find((x) => x.work_id === btn.getAttribute('data-id')) || null;
      renderWorksTab(col);
    });
  });
  col.querySelectorAll('.btn-del-work').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-id');
      if (!window.confirm(`確定刪除作品「${id}」？`)) return;
      try {
        await apiJson('/api/admin-content', { method: 'POST', body: JSON.stringify({ action: 'delete', entity: 'works', id }) });
        clearCachedPublicData();
        showToast('作品已刪除');
        await loadAllAdminData();
      } catch (err) { showToast(err.message, true); }
    });
  });
  const swapRows = (idxA, idxB) => {
    if (idxA < 0 || idxB < 0 || idxA >= sortedWorks.length || idxB >= sortedWorks.length) return;
    const temp = sortedWorks[idxA];
    sortedWorks[idxA] = sortedWorks[idxB];
    sortedWorks[idxB] = temp;
    state.data.works = sortedWorks.map((item, i) => ({ ...item, sort_order: String((i + 1) * 10) }));
    renderWorksTab(col);
  };
  col.querySelectorAll('.btn-move-up').forEach((btn) => {
    btn.addEventListener('click', () => swapRows(Number(btn.getAttribute('data-idx')), Number(btn.getAttribute('data-idx')) - 1));
  });
  col.querySelectorAll('.btn-move-down').forEach((btn) => {
    btn.addEventListener('click', () => swapRows(Number(btn.getAttribute('data-idx')), Number(btn.getAttribute('data-idx')) + 1));
  });
  col.querySelector('#btnSaveWorkOrder')?.addEventListener('click', async () => {
    const orders = sortedWorks.map((item, i) => ({ id: item.work_id, sort_order: (i + 1) * 10 }));
    try {
      await apiJson('/api/admin-content', { method: 'POST', body: JSON.stringify({ action: 'batch_reorder', entity: 'works', orders }) });
      clearCachedPublicData();
      showToast('作品排序已更新');
      await loadAllAdminData();
    } catch (err) { showToast(err.message, true); }
  });
}

function renderChaptersTab(col) {
  const ch = state.editingChapter || {
    chapter_id: '', work_id: state.data.works[0]?.work_id || '',
    chapter_num: String((state.data.chapters.length || 0) + 1), unit: '',
    title: '', status: 'published', author_note: '', content_text: ''
  };
  const workOptions = state.data.works
    .map((w) => `<option value="${escapeAttr(w.work_id)}" ${ch.work_id === w.work_id ? 'selected' : ''}>${escapeHtml(w.title)} (${escapeHtml(w.type || 'manga')})</option>`)
    .join('');
  const chapterRows = state.data.chapters.map((c) => `
    <div class="card data-row-card">
      <div>
        <strong>第 ${escapeHtml(c.chapter_num)} ${escapeHtml(c.unit || '話')} ${escapeHtml(c.title || '')}</strong>
        <span class="tag" style="margin-left:6px;">${escapeHtml(c.work_id)}</span>
        <span class="tag">${escapeHtml(c.status)}</span>
        <div style="font-size:12px;color:var(--text-muted);">頁數: ${escapeHtml(c.page_count || '0')}・ID: ${escapeHtml(c.chapter_id)}</div>
      </div>
      <div style="display:flex;gap:6px;">
        <button type="button" class="btn btn-sm btn-ghost btn-edit-ch" data-id="${escapeAttr(c.chapter_id)}">編輯</button>
        <button type="button" class="btn btn-sm btn-danger btn-del-ch" data-id="${escapeAttr(c.chapter_id)}">刪除</button>
      </div>
    </div>
  `).join('');
  col.innerHTML = `
    <div class="card" style="padding:18px;margin-bottom:18px;">
      <strong>章節編輯與批次漫畫上傳（自動轉 WebP）</strong>
      <form id="chapterForm" style="margin-top:12px;">
        <div class="field-grid">
          <div class="field-group">
            <label class="field-label">所屬作品</label>
            <select class="input-ctrl" name="work_id" id="chWorkSelect">${workOptions}</select>
          </div>
          <div class="field-group">
            <label class="field-label">話數（可填小數如 1.5）</label>
            <input type="text" class="input-ctrl" name="chapter_num" value="${escapeAttr(ch.chapter_num)}" required />
          </div>
          <div class="field-group">
            <label class="field-label">單位（回／話／章／篇，自行填）</label>
            <input type="text" class="input-ctrl" name="unit" value="${escapeAttr(ch.unit || localStorage.getItem('chapter_unit') || '話')}" placeholder="例如 回" />
          </div>
          <div class="field-group">
            <label class="field-label">章節標題</label>
            <input type="text" class="input-ctrl" name="title" value="${escapeAttr(ch.title)}" required />
          </div>
          <div class="field-group">
            <label class="field-label">狀態</label>
            <select class="input-ctrl" name="status">
              <option value="published" ${ch.status === 'published' ? 'selected' : ''}>已發布 (published)</option>
              <option value="draft" ${ch.status === 'draft' ? 'selected' : ''}>草稿 (draft)</option>
            </select>
          </div>
        </div>
        <div class="field-group">
          <label class="field-label">漫畫圖片批次上傳區（拖曳多圖、自然排序、可上下調整、自動轉 WebP）</label>
          <div class="drop-zone" id="comicDropZone">
            <div>拖曳多張漫畫圖片到此處，或點擊選擇檔案</div>
            <input type="file" id="comicFileInput" accept="image/*" multiple style="display:none;" />
            <div style="margin-top:10px;display:flex;justify-content:center;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-sm" id="btnPickFiles">選擇圖片</button>
              <button type="button" class="btn btn-sm btn-primary" id="btnStartUpload">開始轉檔並上傳圖片</button>
            </div>
          </div>
          <div id="uploadQueueList" style="margin-top:10px;"></div>
        </div>
        <div class="field-group">
          <label class="field-label">小說正文（若此作品為小說類型則填寫）</label>
          <textarea class="input-ctrl" name="content_text" style="min-height:140px;">${escapeHtml(ch.content_text || '')}</textarea>
        </div>
        <div class="field-group">
          <label class="field-label">話末作者後記（選填）</label>
          <textarea class="input-ctrl" name="author_note">${escapeHtml(ch.author_note || '')}</textarea>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="submit" class="btn btn-primary" id="btnSaveChapter">儲存章節至試算表</button>
          ${state.editingChapter ? '<button type="button" class="btn btn-ghost" id="btnNewChapter">切換為新增新話</button>' : ''}
        </div>
      </form>
    </div>
    <div class="card" style="padding:18px;">
      <strong style="display:block;margin-bottom:10px;">現有章節列表</strong>
      ${chapterRows || '<div class="empty-state">尚無章節</div>'}
    </div>
  `;
  const chForm = col.querySelector('#chapterForm');
  const workSel = col.querySelector('#chWorkSelect');
  const getSelectedWorkType = () => {
    const wObj = state.data.works.find((x) => x.work_id === workSel?.value);
    return wObj?.type || 'manga';
  };
  state.uploader = createUploaderController({
    dropZoneEl: col.querySelector('#comicDropZone'),
    fileInputEl: col.querySelector('#comicFileInput'),
    pickBtnEl: col.querySelector('#btnPickFiles'),
    startBtnEl: col.querySelector('#btnStartUpload'),
    queueListEl: col.querySelector('#uploadQueueList'),
    getWorkId: () => workSel?.value || 'misc',
    getWorkType: getSelectedWorkType,
    onStatus: (msg, isErr) => showToast(msg, isErr)
  });
  if (state.editingChapter?.chapter_id) {
    const existingPages = state.data.pages
      .filter((p) => p.chapter_id === state.editingChapter.chapter_id)
      .sort((a, b) => Number(a.page_num) - Number(b.page_num))
      .map((p, i) => ({
        id: p.page_id || `ex-${i}`, name: `第 ${i + 1} 頁`, status: 'uploaded', progress: 100,
        url: p.image_url, width: Number(p.width || 0), height: Number(p.height || 0), error: ''
      }));
    state.uploader.setInitialPages(existingPages);
  }
  updatePreview(`
    <div class="tag tag-accent" style="margin-bottom:8px;">章節預覽</div>
    <h3 style="margin:0 0 6px;">第 ${escapeHtml(ch.chapter_num)} 話 ${escapeHtml(ch.title || '未命名章節')}</h3>
    <p style="margin:0;color:var(--text-secondary);font-size:13px;white-space:pre-line;">${escapeHtml(ch.author_note || ch.content_text || '可於左側上傳圖片或撰寫小說正文')}</p>
  `);
  chForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(chForm);
    const uploadedPages = state.uploader ? state.uploader.getUploadedPages() : [];
    const totalQueue = state.uploader ? state.uploader.getQueueCount() : 0;
    if (totalQueue > 0 && uploadedPages.length < totalQueue) {
      showToast('尚有圖片尚未完成上傳，請先完成上傳或重試失敗項目', true);
      return;
    }
    const chapterPayload = {
      chapter_id: state.editingChapter?.chapter_id || '',
      work_id: fd.get('work_id'), chapter_num: fd.get('chapter_num'), title: fd.get('title'),
      status: fd.get('status'), unit: fd.get('unit') || '話', author_note: fd.get('author_note'), content_text: fd.get('content_text'),
      cover_url: uploadedPages[0]?.image_url || state.editingChapter?.cover_url || ''
    };
    try {
      localStorage.setItem('chapter_unit', chapterPayload.unit || '話');
      await apiJson('/api/admin-content', {
        method: 'POST',
        body: JSON.stringify({
          action: 'save_chapter_with_pages', chapter: chapterPayload, pages: uploadedPages,
          replace_pages: uploadedPages.length > 0 || !state.editingChapter?.chapter_id
        })
      });
      state.editingChapter = null;
      clearCachedPublicData();
      showToast('章節與頁面已寫入試算表');
      await loadAllAdminData();
    } catch (err) { showToast(err.message, true); }
  });
  col.querySelector('#btnNewChapter')?.addEventListener('click', () => { state.editingChapter = null; renderChaptersTab(col); });
  col.querySelectorAll('.btn-edit-ch').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.editingChapter = state.data.chapters.find((c) => c.chapter_id === btn.getAttribute('data-id')) || null;
      renderChaptersTab(col);
    });
  });
  col.querySelectorAll('.btn-del-ch').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-id');
      if (!window.confirm(`確定刪除章節「${id}」？`)) return;
      try {
        await apiJson('/api/admin-content', { method: 'POST', body: JSON.stringify({ action: 'delete', entity: 'chapters', id }) });
        clearCachedPublicData();
        showToast('章節已刪除');
        await loadAllAdminData();
      } catch (err) { showToast(err.message, true); }
    });
  });
}

function renderExtrasTab(col) {
  const ent = state.subEntity;
  const rowsMap = {
    shorts: { list: state.data.shorts, idField: 'short_id', titleField: 'title' },
    columns: { list: state.data.columns, idField: 'column_id', titleField: 'title' },
    shop_items: { list: state.data.shop_items, idField: 'item_id', titleField: 'title' },
    tasks: { list: state.data.tasks, idField: 'task_id', titleField: 'title' }
  };
  const currentCfg = rowsMap[ent] || rowsMap.shorts;
  const edit = state.editingExtra || {};
  const rowsHtml = (currentCfg.list || []).map((r) => `
    <div class="card data-row-card">
      <div>
        <strong>${escapeHtml(r[currentCfg.titleField] || r[currentCfg.idField])}</strong>
        <span class="tag" style="margin-left:6px;">${escapeHtml(r.status || 'published')}</span>
      </div>
      <div style="display:flex;gap:6px;">
        <button type="button" class="btn btn-sm btn-ghost btn-edit-ex" data-id="${escapeAttr(r[currentCfg.idField])}">編輯</button>
        <button type="button" class="btn btn-sm btn-danger btn-del-ex" data-id="${escapeAttr(r[currentCfg.idField])}">刪除</button>
      </div>
    </div>
  `).join('');
  col.innerHTML = `
    <div class="card" style="padding:18px;">
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px;">
        <button type="button" class="btn btn-sm ${ent === 'shorts' ? 'btn-primary' : 'btn-ghost'} btn-sub" data-ent="shorts">圖文短篇</button>
        <button type="button" class="btn btn-sm ${ent === 'columns' ? 'btn-primary' : 'btn-ghost'} btn-sub" data-ent="columns">作者專欄</button>
        <button type="button" class="btn btn-sm ${ent === 'shop_items' ? 'btn-primary' : 'btn-ghost'} btn-sub" data-ent="shop_items">賣場展示</button>
        <button type="button" class="btn btn-sm ${ent === 'tasks' ? 'btn-primary' : 'btn-ghost'} btn-sub" data-ent="tasks">任務面板</button>
      </div>
      <form id="extraForm" style="margin-bottom:16px;">
        <input type="hidden" name="${escapeAttr(currentCfg.idField)}" value="${escapeAttr(edit[currentCfg.idField] || '')}" />
        <div class="field-grid">
          <div class="field-group">
            <label class="field-label">標題</label>
            <input type="text" class="input-ctrl" name="title" value="${escapeAttr(edit.title || '')}" required />
          </div>
          <div class="field-group">
            <label class="field-label">狀態</label>
            <select class="input-ctrl" name="status">
              <option value="published" ${edit.status === 'published' ? 'selected' : ''}>published / open</option>
              <option value="draft" ${edit.status === 'draft' ? 'selected' : ''}>draft / hidden</option>
            </select>
          </div>
          ${ent === 'shop_items' ? `
            <div class="field-group"><label class="field-label">價格標示</label><input type="text" class="input-ctrl" name="price_label" value="${escapeAttr(edit.price_label || '')}" /></div>
            <div class="field-group"><label class="field-label">外部賣場網址</label><input type="text" class="input-ctrl" name="external_url" value="${escapeAttr(edit.external_url || '')}" /></div>
          ` : ''}
          ${ent === 'tasks' ? `
            <div class="field-group"><label class="field-label">預算標示</label><input type="text" class="input-ctrl" name="budget_label" value="${escapeAttr(edit.budget_label || '')}" /></div>
            <div class="field-group"><label class="field-label">聯絡或專案連結</label><input type="text" class="input-ctrl" name="contact_url" value="${escapeAttr(edit.contact_url || '')}" /></div>
          ` : ''}
        </div>
        <div class="field-group">
          ${imageFieldHtml('圖片（選填）', ent === 'columns' ? 'cover_url' : 'image_url', edit.cover_url || edit.image_url || '')}
        </div>
        <div class="field-group">
          <label class="field-label">內文或說明</label>
          <textarea class="input-ctrl" name="${ent === 'tasks' ? 'summary' : 'body'}">${escapeHtml(edit.summary || edit.body || '')}</textarea>
        </div>
        <button type="submit" class="btn btn-primary">儲存項目</button>
      </form>
      ${rowsHtml || '<div class="empty-state">尚無資料</div>'}
    </div>
  `;
  col.querySelectorAll('.btn-sub').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.subEntity = btn.getAttribute('data-ent');
      state.editingExtra = null;
      renderExtrasTab(col);
    });
  });
  const form = col.querySelector('#extraForm');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const item = Object.fromEntries(new FormData(form).entries());
    try {
      await apiJson('/api/admin-content', { method: 'POST', body: JSON.stringify({ action: 'upsert', entity: ent, item }) });
      state.editingExtra = null;
      clearCachedPublicData();
      showToast('內容已儲存');
      await loadAllAdminData();
    } catch (err) { showToast(err.message, true); }
  });
  col.querySelectorAll('.btn-edit-ex').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.editingExtra = (currentCfg.list || []).find((x) => x[currentCfg.idField] === btn.getAttribute('data-id')) || null;
      renderExtrasTab(col);
    });
  });
  col.querySelectorAll('.btn-del-ex').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!window.confirm('確定刪除此項目？')) return;
      try {
        await apiJson('/api/admin-content', { method: 'POST', body: JSON.stringify({ action: 'delete', entity: ent, id: btn.getAttribute('data-id') }) });
        clearCachedPublicData();
        showToast('項目已刪除');
        await loadAllAdminData();
      } catch (err) { showToast(err.message, true); }
    });
  });
}

function renderAdsTab(col) {
  const ad = state.editingAd || {
    ad_id: '', title: '', image_url: '', target_url: '', sponsor_name: '',
    status: 'active', sort_order: String((state.data.ad_boards.length + 1) * 10)
  };
  const rowsHtml = state.data.ad_boards.map((item) => `
    <div class="card data-row-card">
      <div>
        <strong>${escapeHtml(item.title || item.sponsor_name || item.ad_id)}</strong>
        <span class="tag" style="margin-left:6px;">${escapeHtml(item.status)}</span>
        <div style="font-size:12px;color:var(--text-muted);">排序: ${escapeHtml(item.sort_order || '0')}・連結: ${escapeHtml(item.target_url || '')}</div>
      </div>
      <div style="display:flex;gap:6px;">
        <button type="button" class="btn btn-sm btn-ghost btn-edit-ad" data-id="${escapeAttr(item.ad_id)}">編輯</button>
        <button type="button" class="btn btn-sm btn-danger btn-del-ad" data-id="${escapeAttr(item.ad_id)}">刪除</button>
      </div>
    </div>
  `).join('');
  col.innerHTML = `
    <div class="card" style="padding:18px;margin-bottom:16px;">
      <strong>廣告看板上下架與排序（僅於 /ads 看板牆顯示）</strong>
      <form id="adForm" style="margin-top:12px;">
        <input type="hidden" name="ad_id" value="${escapeAttr(ad.ad_id)}" />
        <div class="field-grid">
          <div class="field-group"><label class="field-label">看板標題</label><input type="text" class="input-ctrl" name="title" value="${escapeAttr(ad.title)}" required /></div>
          <div class="field-group"><label class="field-label">贊助或合作方名稱</label><input type="text" class="input-ctrl" name="sponsor_name" value="${escapeAttr(ad.sponsor_name)}" /></div>
          <div class="field-group">
            <label class="field-label">上下架狀態</label>
            <select class="input-ctrl" name="status">
              <option value="active" ${ad.status === 'active' ? 'selected' : ''}>上架中 (active)</option>
              <option value="inactive" ${ad.status === 'inactive' ? 'selected' : ''}>已下架 (inactive)</option>
            </select>
          </div>
          <div class="field-group"><label class="field-label">排序權重</label><input type="number" class="input-ctrl" name="sort_order" value="${escapeAttr(ad.sort_order)}" /></div>
        </div>
        <div class="field-group">${imageFieldHtml('看板圖片', 'image_url', ad.image_url)}</div>
        <div class="field-group"><label class="field-label">點擊跳轉網址</label><input type="text" class="input-ctrl" name="target_url" value="${escapeAttr(ad.target_url)}" /></div>
        <button type="submit" class="btn btn-primary">儲存看板</button>
      </form>
    </div>
    <div class="card" style="padding:18px;">
      <strong style="display:block;margin-bottom:10px;">現有看板列表</strong>
      ${rowsHtml || '<div class="empty-state">尚無廣告看板</div>'}
    </div>
  `;
  const adForm = col.querySelector('#adForm');
  const syncAdPreview = () => {
    const fd = new FormData(adForm);
    updatePreview(`
      <div class="billboard-tile">
        ${fd.get('image_url') ? `<img src="${escapeAttr(fd.get('image_url'))}" alt="預覽" />` : '<div style="height:100%;display:flex;align-items:center;justify-content:center;color:var(--text-muted);">看板圖片預覽</div>'}
        <div class="billboard-caption">${escapeHtml(fd.get('title') || '看板標題')}</div>
      </div>
    `);
  };
  syncAdPreview();
  adForm.addEventListener('input', syncAdPreview);
  adForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const item = Object.fromEntries(new FormData(adForm).entries());
    try {
      await apiJson('/api/admin-content', { method: 'POST', body: JSON.stringify({ action: 'upsert', entity: 'ad_boards', item }) });
      state.editingAd = null;
      clearCachedPublicData();
      showToast('廣告看板已儲存');
      await loadAllAdminData();
    } catch (err) { showToast(err.message, true); }
  });
  col.querySelectorAll('.btn-edit-ad').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.editingAd = state.data.ad_boards.find((x) => x.ad_id === btn.getAttribute('data-id')) || null;
      renderAdsTab(col);
    });
  });
  col.querySelectorAll('.btn-del-ad').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!window.confirm('確定刪除此看板？')) return;
      try {
        await apiJson('/api/admin-content', { method: 'POST', body: JSON.stringify({ action: 'delete', entity: 'ad_boards', id: btn.getAttribute('data-id') }) });
        clearCachedPublicData();
        showToast('看板已刪除');
        await loadAllAdminData();
      } catch (err) { showToast(err.message, true); }
    });
  });
}

function renderThemeTab(col) {
  const s = state.data.settings || {};
  col.innerHTML = `
    <div class="card" style="padding:18px;">
      <strong>全站主題色、字體與公告設定</strong>
      <form id="settingsForm" style="margin-top:12px;">
        <div class="field-grid">
          <div class="field-group"><label class="field-label">網站主標題</label><input type="text" class="input-ctrl" name="site_title" value="${escapeAttr(s.site_title || 'A_MEDIA0108')}" /></div>
          <div class="field-group"><label class="field-label">網站副標題</label><input type="text" class="input-ctrl" name="site_subtitle" value="${escapeAttr(s.site_subtitle || '')}" /></div>
          <div class="field-group">
            <label class="field-label">預設主題</label>
            <select class="input-ctrl" name="default_theme">
              <option value="dark" ${s.default_theme === 'dark' ? 'selected' : ''}>深色為主 (dark)</option>
              <option value="light" ${s.default_theme === 'light' ? 'selected' : ''}>淺色模式 (light)</option>
            </select>
          </div>
          <div class="field-group"><label class="field-label">主色調 HEX</label><input type="text" class="input-ctrl" name="accent_color" value="${escapeAttr(s.accent_color || '#e5a93c')}" /></div>
          <div class="field-group">
            <label class="field-label">字體預設</label>
            <select class="input-ctrl" name="font_preset">
              <option value="sans-serif" ${s.font_preset === 'sans-serif' ? 'selected' : ''}>黑體無襯線 (sans-serif)</option>
              <option value="serif" ${s.font_preset === 'serif' ? 'selected' : ''}>明體襯線 (serif)</option>
            </select>
          </div>
        </div>
        <div class="field-group"><label class="field-label">全站公告列（留空則隱藏）</label><input type="text" class="input-ctrl" name="announcement" value="${escapeAttr(s.announcement || '')}" /></div>
        <button type="submit" class="btn btn-primary">儲存並發布設定</button>
      </form>
    </div>
  `;
  const form = col.querySelector('#settingsForm');
  form.addEventListener('input', () => {
    const previewSettings = { ...state.data.settings, ...Object.fromEntries(new FormData(form).entries()) };
    applyVisualPrefs(getUserPrefs(), previewSettings);
    updatePreview(`
      <div style="font-weight:700;font-size:16px;">${escapeHtml(previewSettings.site_title || '')}</div>
      <div style="color:var(--text-secondary);font-size:13px;margin-top:4px;">${escapeHtml(previewSettings.site_subtitle || '')}</div>
      <div class="tag tag-accent" style="margin-top:10px;">主色：${escapeHtml(previewSettings.accent_color)}・字體：${escapeHtml(previewSettings.font_preset)}</div>
    `);
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const settingsPayload = Object.fromEntries(new FormData(form).entries());
    try {
      await apiJson('/api/admin-content', { method: 'POST', body: JSON.stringify({ action: 'save_settings', settings: settingsPayload }) });
      clearCachedPublicData();
      showToast('網站設定已儲存並更新快取版本');
      await loadAllAdminData();
    } catch (err) { showToast(err.message, true); }
  });
}

function renderActiveTab() {
  const col = document.getElementById('adminEditorCol');
  if (!col) return;
  document.querySelectorAll('#adminTabs [data-tab]').forEach((btn) => {
    const active = btn.getAttribute('data-tab') === state.activeTab;
    btn.classList.toggle('btn-primary', active);
    btn.classList.toggle('btn-ghost', !active);
  });
  if (state.activeTab === 'chapters') renderChaptersTab(col);
  else if (state.activeTab === 'extras') renderExtrasTab(col);
  else if (state.activeTab === 'ads') renderAdsTab(col);
  else if (state.activeTab === 'theme') renderThemeTab(col);
  else renderWorksTab(col);
}

async function enterWorkspace() {
  document.getElementById('loginPanel').style.display = 'none';
  document.getElementById('workspacePanel').style.display = '';
  await loadAllAdminData();
}

async function initAdmin() {
  applyVisualPrefs(getUserPrefs());
  renderSiteHeader(document.getElementById('siteHeader'), {}, '/admin');
  renderSiteFooter(document.getElementById('siteFooter'), {});
  document.querySelectorAll('#adminTabs [data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.getAttribute('data-tab');
      renderActiveTab();
    });
  });
  document.getElementById('loginForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msgEl = document.getElementById('loginMsg');
    if (msgEl) msgEl.textContent = '';
    const password = document.getElementById('adminPasswordInput')?.value || '';
    try {
      await apiJson('/api/admin-auth', { method: 'POST', body: JSON.stringify({ action: 'login', password }) });
      await enterWorkspace();
    } catch (err) {
      if (msgEl) msgEl.textContent = err.message;
    }
  });
  document.getElementById('btnLogout')?.addEventListener('click', async () => {
    await apiJson('/api/admin-auth', { method: 'POST', body: JSON.stringify({ action: 'logout' }) }).catch(() => {});
    window.location.reload();
  });
  document.getElementById('btnReloadAll')?.addEventListener('click', async () => {
    try {
      clearCachedPublicData();
      await loadAllAdminData();
      showToast('已重新同步試算表資料');
    } catch (err) { showToast(err.message, true); }
  });
  const authed = await checkAuthStatus();
  if (authed) await enterWorkspace();
}

initAdmin();
