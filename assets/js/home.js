import {
  getUserPrefs,
  applyVisualPrefs,
  getLatestReadingProgress,
  fetchPublicData,
  buildReaderUrl,
  buildWorkUrl,
  renderSiteHeader,
  renderSiteFooter,
  escapeHtml,
  escapeAttr
} from './store.js';

function formatTypeLabel(type) {
  const t = String(type || 'manga').toLowerCase();
  if (t === 'webtoon') return '條漫';
  if (t === 'novel') return '小說';
  return '頁漫';
}

function formatStatusLabel(status) {
  const s = String(status || 'ongoing').toLowerCase();
  if (s === 'completed') return '已完結';
  if (s === 'hiatus') return '休刊中';
  return '連載中';
}

function renderContinueSection() {
  const section = document.getElementById('continueSection');
  const card = document.getElementById('continueCard');
  if (!section || !card) return;

  const progress = getLatestReadingProgress();
  if (!progress || !progress.chapterId) {
    section.style.display = 'none';
    return;
  }

  const readUrl = buildReaderUrl(
    { chapter_id: progress.chapterId, work_type: progress.workType },
    { type: progress.workType },
    progress.pageNum || 1
  );
  const workUrl = buildWorkUrl(progress.workId);
  const chLabel = progress.chapterTitle ? `第 ${progress.chapterNum || ''} 話・${progress.chapterTitle}` : `第 ${progress.chapterNum || ''} 話`;
  const pageLabel = progress.workType === 'novel' ? '' : `・第 ${progress.pageNum || 1} 頁`;

  card.innerHTML = `
    <div class="card continue-banner">
      <div>
        <div class="latest-work-tag">繼續閱讀</div>
        <div class="latest-chapter-title" style="margin-top:2px;">
          ${escapeHtml(progress.workTitle || progress.workId)} — ${escapeHtml(chLabel)}${escapeHtml(pageLabel)}
        </div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <a class="btn btn-sm btn-ghost" href="${escapeAttr(workUrl)}">作品頁</a>
        <a class="btn btn-sm btn-primary" href="${escapeAttr(readUrl)}">立即接續</a>
      </div>
    </div>
  `;
  section.style.display = '';
}

function renderWorksGrid(works = []) {
  const grid = document.getElementById('worksGrid');
  const countEl = document.getElementById('worksCount');
  if (!grid) return;

  if (countEl) {
    countEl.textContent = `共 ${works.length} 部作品`;
  }

  if (!Array.isArray(works) || works.length === 0) {
    grid.innerHTML = '<div class="empty-state">目前尚無已發布作品，可前往後台新增。</div>';
    return;
  }

  grid.innerHTML = works
    .map((w) => {
      const workUrl = buildWorkUrl(w.work_id);
      const coverHtml = w.cover_url
        ? `<img class="work-cover" src="${escapeAttr(w.cover_url)}" alt="${escapeAttr(w.title)}" loading="lazy" />`
        : `<div class="work-cover" style="display:flex;align-items:center;justify-content:center;color:var(--text-muted);font-size:13px;">無封面</div>`;

      return `
        <a class="card work-card" href="${escapeAttr(workUrl)}">
          <div class="work-cover-wrap">${coverHtml}</div>
          <div class="work-body">
            <h2 class="work-title">${escapeHtml(w.title)}</h2>
            <p class="work-subtitle">${escapeHtml(w.subtitle || w.summary || '')}</p>
            <div class="tag-row">
              <span class="tag tag-accent">${escapeHtml(formatTypeLabel(w.type))}</span>
              <span class="tag">${escapeHtml(formatStatusLabel(w.status))}</span>
            </div>
          </div>
        </a>
      `;
    })
    .join('');
}

function renderLatestList(latestChapters = []) {
  const listEl = document.getElementById('latestList');
  if (!listEl) return;

  if (!Array.isArray(latestChapters) || latestChapters.length === 0) {
    listEl.innerHTML = '<div class="empty-state">目前尚無最新更新章節。</div>';
    return;
  }

  listEl.innerHTML = latestChapters
    .slice(0, 8)
    .map((ch) => {
      const readUrl = buildReaderUrl(ch, { type: ch.work_type }, 1);
      return `
        <a class="card latest-item" href="${escapeAttr(readUrl)}">
          <div style="min-width:0;">
            <div class="latest-work-tag">${escapeHtml(ch.work_title || ch.work_id)}</div>
            <div class="latest-chapter-title">第 ${escapeHtml(ch.chapter_num)} 話 ${escapeHtml(ch.title || '')}</div>
          </div>
          <span class="latest-date">${escapeHtml((ch.published_at || '').slice(0, 10))}</span>
        </a>
      `;
    })
    .join('');
}

function renderShortsPreview(shorts = []) {
  const section = document.getElementById('shortsSection');
  const listEl = document.getElementById('shortsList');
  if (!section || !listEl) return;

  if (!Array.isArray(shorts) || shorts.length === 0) {
    section.style.display = 'none';
    return;
  }

  section.style.display = '';
  listEl.innerHTML = shorts
    .slice(0, 4)
    .map((s) => `
      <a class="card latest-item" href="/work?view=shorts">
        <div style="min-width:0;">
          <div class="latest-work-tag">圖文短篇</div>
          <div class="latest-chapter-title">${escapeHtml(s.title || s.body || '')}</div>
        </div>
        <span class="latest-date">${escapeHtml((s.created_at || '').slice(0, 10))}</span>
      </a>
    `)
    .join('');
}

function renderColumnsPreview(columns = []) {
  const section = document.getElementById('columnsSection');
  const listEl = document.getElementById('columnsList');
  if (!section || !listEl) return;

  if (!Array.isArray(columns) || columns.length === 0) {
    section.style.display = 'none';
    return;
  }

  section.style.display = '';
  listEl.innerHTML = columns
    .slice(0, 4)
    .map((col) => `
      <a class="card latest-item" href="/work?view=columns">
        <div style="min-width:0;">
          <div class="latest-work-tag">作者專欄</div>
          <div class="latest-chapter-title">${escapeHtml(col.title || '')}</div>
        </div>
        <span class="latest-date">${escapeHtml((col.published_at || '').slice(0, 10))}</span>
      </a>
    `)
    .join('');
}

async function initHome() {
  const prefs = getUserPrefs();
  applyVisualPrefs(prefs);
  renderContinueSection();

  const headerEl = document.getElementById('siteHeader');
  const footerEl = document.getElementById('siteFooter');
  renderSiteHeader(headerEl, {}, '/');
  renderSiteFooter(footerEl, {});

  try {
    const data = await fetchPublicData({ scope: 'all' });
    if (data?.settings) {
      document.title = data.settings.site_title || document.title;
      applyVisualPrefs(prefs, data.settings);
      renderSiteHeader(headerEl, data.settings, '/');
      renderSiteFooter(footerEl, data.settings);
    }
    renderWorksGrid(data.works || []);
    renderLatestList(data.latestChapters || []);
    renderShortsPreview(data.shorts || []);
    renderColumnsPreview(data.columns || []);
  } catch (err) {
    const grid = document.getElementById('worksGrid');
    if (grid) {
      grid.innerHTML = `<div class="empty-state">${escapeHtml(err?.message || '載入首頁資料失敗')}</div>`;
    }
  }
}

initHome();
