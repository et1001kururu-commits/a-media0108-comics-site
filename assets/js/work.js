import {
  getUserPrefs,
  applyVisualPrefs,
  getWorkProgress,
  fetchPublicData,
  buildReaderUrl,
  formatChapterLabel,
  buildWorkUrl,
  renderSiteHeader,
  renderSiteFooter,
  escapeHtml,
  escapeAttr
} from './store.js?v=7';

function resolveRouteParams() {
  const params = new URLSearchParams(window.location.search);
  const view = String(params.get('view') || '').toLowerCase();
  let workId = String(params.get('id') || params.get('workId') || '').trim();
  if (!workId && !view) {
    const parts = window.location.pathname.replace(/^\/+|\/+$/g, '').split('/');
    if (parts[0] === 'work' && parts[1]) {
      workId = decodeURIComponent(parts[1]);
    }
  }
  return { view, workId };
}


const DEMO_WORKS=[{work_id:'demo1',title:'示範・粟特人 SOGDIANS',subtitle:'佔位卡，後台新增作品後自動替換',type:'manga',status:'ongoing'},{work_id:'demo2',title:'示範・用錯對話框的世界',subtitle:'佔位卡，看卡片排版用',type:'webtoon',status:'ongoing'}];
const DEMO_ADS=[{title:'示範看板 01',sponsor_name:'A_MEDIA0108'},{title:'示範看板 02',sponsor_name:'合作夥伴位'},{title:'示範看板 03',sponsor_name:'駐村招募'}];
const DEMO_SHOP=[{title:'示範商品・設定集',subtitle:'佔位，後台新增後替換',price_label:'NT$ 380',badge:'示範'},{title:'示範商品・明信片組',subtitle:'佔位，外部賣場連結',price_label:'NT$ 220',badge:'示範'}];

function renderAdsView(root, adBoards = []) {
  const tiles = (adBoards?.length?adBoards:DEMO_ADS)
    .map((ad) => {
      const target = ad.target_url ? `href="${escapeAttr(ad.target_url)}" target="_blank" rel="noopener noreferrer"` : '';
      const imgHtml = ad.image_url
        ? `<img src="${escapeAttr(ad.image_url)}" alt="${escapeAttr(ad.title || ad.sponsor_name || '看板')}" loading="lazy" />`
        : `<div style="height:100%;display:flex;align-items:center;justify-content:center;color:var(--text-muted);">${escapeHtml(ad.title || '看板')}</div>`;
      return `
        <a class="billboard-tile" ${target}>
          ${imgHtml}
          <div class="billboard-caption">${escapeHtml(ad.title || ad.sponsor_name || '廣告看板')}</div>
        </a>
      `;
    })
    .join('');
  root.innerHTML = `
    <div class="section-header">
      <h1 class="section-title">澀谷看板廣告區</h1>
      <span class="section-meta">獨立分頁展示，點選看板前往外部連結</span>
    </div>
    ${tiles ? `<div class="billboard-grid">${tiles}</div>` : '<div class="empty-state">目前尚無上架中的廣告看板。</div>'}
  `;
}

function renderShopView(root, shopItems = []) {
  const cards = (shopItems?.length?shopItems:DEMO_SHOP)
    .map((item) => {
      const linkBtn = item.external_url
        ? `<a class="btn btn-sm btn-primary" href="${escapeAttr(item.external_url)}" target="_blank" rel="noopener noreferrer">前往賣場</a>`
        : '';
      const imgHtml = item.image_url
        ? `<img class="work-cover" src="${escapeAttr(item.image_url)}" alt="${escapeAttr(item.title)}" loading="lazy" />`
        : `<div class="work-cover" style="display:flex;align-items:center;justify-content:center;color:var(--text-muted);font-size:13px;">無商品圖</div>`;
      return `
        <div class="card work-card">
          <div class="work-cover-wrap">${imgHtml}</div>
          <div class="work-body">
            <h2 class="work-title">${escapeHtml(item.title)}</h2>
            <p class="work-subtitle">${escapeHtml(item.subtitle || '')}</p>
            <div class="tag-row">
              ${item.price_label ? `<span class="tag tag-accent">${escapeHtml(item.price_label)}</span>` : ''}
              ${item.badge ? `<span class="tag">${escapeHtml(item.badge)}</span>` : ''}
            </div>
            <div style="margin-top:10px;">${linkBtn}</div>
          </div>
        </div>
      `;
    })
    .join('');
  root.innerHTML = `
    <div class="section-header">
      <h1 class="section-title">作品與周邊賣場</h1>
      <span class="section-meta">外部賣場連結展示</span>
    </div>
    ${cards ? `<div class="works-grid">${cards}</div>` : '<div class="empty-state">目前尚無上架商品。</div>'}
  `;
}

function renderShortsView(root, shorts = []) {
  const items = (shorts || [])
    .map((s) => `
      <article class="card" style="padding:16px;display:flex;flex-direction:column;gap:10px;">
        <div style="display:flex;justify-content:space-between;gap:12px;">
          <strong>${escapeHtml(s.title || '短篇動態')}</strong>
          <span class="latest-date">${escapeHtml((s.created_at || '').slice(0, 10))}</span>
        </div>
        ${s.image_url ? `<img src="${escapeAttr(s.image_url)}" alt="${escapeAttr(s.title || '短篇配圖')}" loading="lazy" style="border-radius:8px;max-height:520px;object-fit:contain;" />` : ''}
        ${s.body ? `<p style="margin:0;color:var(--text-secondary);white-space:pre-line;">${escapeHtml(s.body)}</p>` : ''}
      </article>
    `)
    .join('');
  root.innerHTML = `
    <div class="section-header">
      <h1 class="section-title">圖文短篇流</h1>
      <span class="section-meta">共 ${shorts.length} 則</span>
    </div>
    ${items ? `<div style="display:flex;flex-direction:column;gap:14px;">${items}</div>` : '<div class="empty-state">目前尚無圖文短篇。</div>'}
  `;
}

function renderColumnsView(root, columns = []) {
  const items = (columns || [])
    .map((col) => `
      <article class="card" style="padding:20px;display:flex;flex-direction:column;gap:10px;">
        <div style="display:flex;justify-content:space-between;gap:12px;">
          <h2 style="margin:0;font-size:18px;">${escapeHtml(col.title)}</h2>
          <span class="latest-date">${escapeHtml((col.published_at || '').slice(0, 10))}</span>
        </div>
        ${col.subtitle ? `<div style="color:var(--text-secondary);font-size:14px;">${escapeHtml(col.subtitle)}</div>` : ''}
        ${col.cover_url ? `<img src="${escapeAttr(col.cover_url)}" alt="${escapeAttr(col.title)}" loading="lazy" style="border-radius:8px;max-height:360px;object-fit:cover;" />` : ''}
        <div style="white-space:pre-line;line-height:1.8;">${escapeHtml(col.body || '')}</div>
      </article>
    `)
    .join('');
  root.innerHTML = `
    <div class="section-header">
      <h1 class="section-title">作者專欄</h1>
      <span class="section-meta">共 ${columns.length} 篇</span>
    </div>
    ${items ? `<div style="display:flex;flex-direction:column;gap:16px;">${items}</div>` : '<div class="empty-state">目前尚無專欄文章。</div>'}
  `;
}

function renderMemberView(root) {
  root.innerHTML = `
    <div class="card" style="padding:24px;">
      <h1 class="section-title" style="margin-bottom:10px;">會員與駐村入口（預留）</h1>
      <p style="margin:0 0 12px;color:var(--text-secondary);">
        此區塊為未來會員系統、創作者駐村與專案任務面板預留入口，第一版聚焦內容發布與閱讀體驗。
      </p>
      <a class="btn btn-sm btn-ghost" href="/">返回首頁</a>
    </div>
  `;
}

function renderWorksCatalog(root, works = []) {
  const cards = (works?.length?works:DEMO_WORKS)
    .map((w) => {
      const workUrl = buildWorkUrl(w.work_id);
      const imgHtml = w.cover_url
        ? `<img class="work-cover" src="${escapeAttr(w.cover_url)}" alt="${escapeAttr(w.title)}" loading="lazy" />`
        : `<div class="work-cover" style="display:flex;align-items:center;justify-content:center;color:var(--text-muted);font-size:13px;">無封面</div>`;
      return `
        <a class="card work-card" href="${escapeAttr(workUrl)}">
          <div class="work-cover-wrap">${imgHtml}</div>
          <div class="work-body">
            <h2 class="work-title">${escapeHtml(w.title)}</h2>
            <p class="work-subtitle">${escapeHtml(w.subtitle || w.summary || '')}</p>
            <div class="tag-row">
              <span class="tag tag-accent">${escapeHtml(w.type || 'manga')}</span>
              <span class="tag">${escapeHtml(w.status || 'ongoing')}</span>
            </div>
          </div>
        </a>
      `;
    })
    .join('');
  root.innerHTML = `
    <div class="section-header">
      <h1 class="section-title">全部作品</h1>
      <span class="section-meta">共 ${works.length} 部</span>
    </div>
    ${cards ? `<div class="works-grid">${cards}</div>` : '<div class="empty-state">目前尚無作品。</div>'}
  `;
}

function renderWorkDetail(root, work, chapters = []) {
  if (!work) {
    root.innerHTML = '<div class="empty-state">找不到指定作品，可能尚未發布或網址有誤。</div>';
    return;
  }
  document.title = `${work.title} — A_MEDIA0108`;
  const progress = getWorkProgress(work.work_id);
  const firstChapter = chapters[0] || null;
  const targetChapter = progress?.chapterId
    ? (chapters.find((c) => c.chapter_id === progress.chapterId) || firstChapter)
    : firstChapter;
  const continueUrl = targetChapter
    ? buildReaderUrl(targetChapter, work, progress?.chapterId === targetChapter.chapter_id ? (progress?.pageNum || 1) : 1)
    : '';
  const shareUrl = `${window.location.origin}${buildWorkUrl(work.work_id)}`;
  const progressNotice = progress && progress.chapterId
    ? `<div class="tag tag-accent" style="margin-top:8px;">上次讀到：第 ${escapeHtml(progress.chapterNum || '')} 話 ${escapeHtml(progress.chapterTitle || '')}${work.type !== 'novel' ? `・第 ${escapeHtml(progress.pageNum || 1)} 頁` : ''}</div>`
    : '';
  const chapterRows = chapters.length
    ? chapters.map((ch) => {
      const chUrl = buildReaderUrl(ch, work, 1);
      const isLast = progress?.chapterId === ch.chapter_id;
      return `
        <a class="card latest-item" href="${escapeAttr(chUrl)}">
          <div style="min-width:0;">
            <div class="latest-chapter-title">
              ${escapeHtml(formatChapterLabel(ch))}
              ${isLast ? '<span class="tag tag-accent" style="margin-left:8px;">上次閱讀</span>' : ''}
            </div>
            <div class="latest-date" style="margin-top:2px;">${escapeHtml((ch.published_at || '').slice(0, 10))}${ch.page_count ? `・${escapeHtml(ch.page_count)} 頁` : ''}</div>
          </div>
          <span class="btn btn-sm btn-ghost">閱讀</span>
        </a>
      `;
    }).join('')
    : '<div class="empty-state">此作品尚未發布章節。</div>';
  root.innerHTML = `
    <section class="card" style="padding:20px;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:20px;">
      <div style="max-width:280px;">
        <div class="work-cover-wrap" style="border-radius:var(--radius-md);">
          ${work.cover_url
            ? `<img class="work-cover" src="${escapeAttr(work.cover_url)}" alt="${escapeAttr(work.title)}" />`
            : `<div class="work-cover" style="display:flex;align-items:center;justify-content:center;color:var(--text-muted);">無封面</div>`}
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:10px;">
        <div class="tag-row" style="padding-top:0;">
          <span class="tag tag-accent">${escapeHtml(work.type || 'manga')}</span>
          <span class="tag">${escapeHtml(work.status || 'ongoing')}</span>
        </div>
        <h1 style="margin:0;font-size:24px;">${escapeHtml(work.title)}</h1>
        ${work.subtitle ? `<div style="color:var(--text-secondary);font-size:14px;">${escapeHtml(work.subtitle)}</div>` : ''}
        <p style="margin:4px 0;white-space:pre-line;color:var(--text-secondary);font-size:14px;">${escapeHtml(work.summary || '尚無作品簡介。')}</p>
        ${progressNotice}
        <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:auto;padding-top:12px;">
          ${continueUrl
            ? `<a class="btn btn-primary" href="${escapeAttr(continueUrl)}">${progress?.chapterId ? '繼續閱讀' : '開始閱讀'}</a>`
            : ''}
          <button type="button" class="btn btn-ghost" id="btnCopyShare" data-share="${escapeAttr(shareUrl)}">複製分享連結</button>
        </div>
      </div>
    </section>
    <section class="section-block">
      <div class="section-header">
        <h2 class="section-title">章節列表</h2>
        <span class="section-meta">共 ${chapters.length} ${escapeHtml(chapters[0]?.unit || '話')}</span>
      </div>
      <div class="latest-list">${chapterRows}</div>
    </section>
  `;
  const copyBtn = root.querySelector('#btnCopyShare');
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      const link = copyBtn.getAttribute('data-share') || window.location.href;
      try {
        await navigator.clipboard.writeText(link);
        copyBtn.textContent = '已複製連結';
        setTimeout(() => { copyBtn.textContent = '複製分享連結'; }, 1800);
      } catch {
        window.prompt('複製以下分享連結：', link);
      }
    });
  }
}

async function initWorkPage() {
  const prefs = getUserPrefs();
  applyVisualPrefs(prefs);
  const headerEl = document.getElementById('siteHeader');
  const footerEl = document.getElementById('siteFooter');
  const rootEl = document.getElementById('pageRoot');
  const { view, workId } = resolveRouteParams();
  const activePath = view ? `/${view}` : '/work';
  renderSiteHeader(headerEl, {}, activePath);
  renderSiteFooter(footerEl, {});
  try {
    const data = await fetchPublicData({ scope: 'all', workId });
    if (data?.settings) {
      applyVisualPrefs(prefs, data.settings);
      renderSiteHeader(headerEl, data.settings, activePath);
      renderSiteFooter(footerEl, data.settings);
    }
    if (view === 'ads') {
      document.title = `廣告看板 — ${data?.settings?.site_title || 'A_MEDIA0108'}`;
      renderAdsView(rootEl, data.adBoards || []);
      return;
    }
    if (view === 'shop') {
      document.title = `作品賣場 — ${data?.settings?.site_title || 'A_MEDIA0108'}`;
      renderShopView(rootEl, data.shopItems || []);
      return;
    }
    if (view === 'shorts') {
      document.title = `圖文短篇流 — ${data?.settings?.site_title || 'A_MEDIA0108'}`;
      renderShortsView(rootEl, data.shorts || []);
      return;
    }
    if (view === 'columns') {
      document.title = `作者專欄 — ${data?.settings?.site_title || 'A_MEDIA0108'}`;
      renderColumnsView(rootEl, data.columns || []);
      return;
    }
    if (view === 'member') {
      document.title = `會員中心 — ${data?.settings?.site_title || 'A_MEDIA0108'}`;
      renderMemberView(rootEl);
      return;
    }
    if (workId) {
      const work = (data.works || []).find((w) => w.work_id === workId) || null;
      const workChapters = (data.chapters || []).filter((c) => c.work_id === workId).sort((a, b) => work?.chapter_order === 'desc' ? Number(b.chapter_num) - Number(a.chapter_num) : Number(a.chapter_num) - Number(b.chapter_num));
      renderWorkDetail(rootEl, work, workChapters);
    } else {
      renderWorksCatalog(rootEl, data.works || []);
    }
  } catch (err) {
    if (rootEl) {
      rootEl.innerHTML = `<div class="empty-state">${escapeHtml(err?.message || '載入頁面資料失敗')}</div>`;
    }
  }
}

initWorkPage();
