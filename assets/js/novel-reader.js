import {
  getUserPrefs,
  updateUserPrefs,
  saveReadingProgress,
  buildReaderUrl,
  buildWorkUrl,
  escapeHtml,
  escapeAttr
} from './store.js';

export async function initNovelReader({ payload, pageParam = 1 }) {
  const work = payload?.work || {};
  const chapter = payload?.chapter || {};
  const nextChapter = payload?.nextChapter || null;
  const prevChapter = payload?.prevChapter || null;

  const prefs = getUserPrefs();
  let fontSize = Number(prefs.novelFontSize || 18);
  let lineHeight = Number(prefs.novelLineHeight || 1.85);
  let nightMode = Boolean(prefs.novelNight ?? true);
  let chromeVisible = true;

  const topBar = document.getElementById('readerTopBar');
  const bottomBar = document.getElementById('readerBottomBar');
  const stageEl = document.getElementById('readerStage');
  const backLink = document.getElementById('btnBackWork');
  const workTitleEl = document.getElementById('readerWorkTitle');
  const chapterTitleEl = document.getElementById('readerChapterTitle');
  const topControlsEl = document.getElementById('readerTopControls');
  const bottomLeftEl = document.getElementById('readerBottomLeft');
  const bottomRightEl = document.getElementById('readerBottomRight');

  document.title = `${work.title || '小說'} 第 ${chapter.chapter_num || ''} 話 — 小說閱讀器`;
  if (backLink) {
    backLink.href = work.work_id ? buildWorkUrl(work.work_id) : '/';
  }
  if (workTitleEl) {
    workTitleEl.textContent = work.title || work.work_id || '作品';
  }
  if (chapterTitleEl) {
    chapterTitleEl.textContent = `第 ${chapter.chapter_num || ''} 話 ${chapter.title || ''}`;
  }

  function setChromeVisible(visible) {
    chromeVisible = Boolean(visible);
    topBar?.classList.toggle('is-hidden', !chromeVisible);
    bottomBar?.classList.toggle('is-hidden', !chromeVisible);
  }

  function applyNovelStyle(wrapEl) {
    if (!wrapEl) return;
    wrapEl.style.fontSize = `${fontSize}px`;
    wrapEl.style.lineHeight = String(lineHeight);
    wrapEl.classList.toggle('is-night', nightMode);
    wrapEl.classList.toggle('is-day', !nightMode);
  }

  function persistProgress() {
    if (!work.work_id || !chapter.chapter_id) return;
    const docHeight = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const ratio = Math.min(1, Math.max(0, window.scrollY / docHeight));
    saveReadingProgress({
      workId: work.work_id,
      workTitle: work.title || '',
      workType: 'novel',
      chapterId: chapter.chapter_id,
      chapterNum: chapter.chapter_num ?? '',
      chapterTitle: chapter.title || '',
      pageNum: Math.max(1, Number(pageParam) || 1),
      scrollRatio: Number(ratio.toFixed(3)),
      mode: 'novel',
      direction: 'vertical'
    });
  }

  function renderControls() {
    if (topControlsEl) {
      topControlsEl.innerHTML = `
        <button type="button" class="btn btn-sm btn-ghost" id="btnFontDec">A-</button>
        <button type="button" class="btn btn-sm btn-ghost" id="btnFontInc">A+</button>
        <button type="button" class="btn btn-sm btn-ghost" id="btnLineToggle">行距 ${lineHeight.toFixed(1)}</button>
        <button type="button" class="btn btn-sm" id="btnNightToggle">${nightMode ? '日間模式' : '夜間模式'}</button>
      `;
      topControlsEl.querySelector('#btnFontDec')?.addEventListener('click', (e) => {
        e.stopPropagation();
        fontSize = Math.max(14, fontSize - 2);
        updateUserPrefs({ novelFontSize: fontSize });
        applyNovelStyle(stageEl.querySelector('#novelWrap'));
      });
      topControlsEl.querySelector('#btnFontInc')?.addEventListener('click', (e) => {
        e.stopPropagation();
        fontSize = Math.min(28, fontSize + 2);
        updateUserPrefs({ novelFontSize: fontSize });
        applyNovelStyle(stageEl.querySelector('#novelWrap'));
      });
      topControlsEl.querySelector('#btnLineToggle')?.addEventListener('click', (e) => {
        e.stopPropagation();
        lineHeight = lineHeight >= 2.2 ? 1.65 : Number((lineHeight + 0.2).toFixed(1));
        updateUserPrefs({ novelLineHeight: lineHeight });
        applyNovelStyle(stageEl.querySelector('#novelWrap'));
        renderControls();
      });
      topControlsEl.querySelector('#btnNightToggle')?.addEventListener('click', (e) => {
        e.stopPropagation();
        nightMode = !nightMode;
        updateUserPrefs({ novelNight: nightMode });
        applyNovelStyle(stageEl.querySelector('#novelWrap'));
        renderControls();
      });
    }
    if (bottomLeftEl) {
      bottomLeftEl.innerHTML = prevChapter
        ? `<a class="btn btn-sm btn-ghost" href="${escapeAttr(buildReaderUrl(prevChapter, { type: 'novel' }, 1))}">上一章</a>`
        : `<span style="font-size:12px;color:var(--text-muted);">已是首章</span>`;
    }
    if (bottomRightEl) {
      bottomRightEl.innerHTML = nextChapter
        ? `<a class="btn btn-sm btn-primary" href="${escapeAttr(buildReaderUrl(nextChapter, { type: 'novel' }, 1))}">下一章</a>`
        : `<a class="btn btn-sm btn-ghost" href="${escapeAttr(buildWorkUrl(work.work_id))}">返回作品頁</a>`;
    }
  }

  const paragraphs = String(chapter.content_text || '')
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const bodyHtml = paragraphs.length
    ? paragraphs.map((p) => `<p style="margin:0 0 1em;text-indent:2em;">${escapeHtml(p)}</p>`).join('')
    : '<div class="empty-state">此章節尚無正文內容。</div>';

  const noteHtml = chapter.author_note
    ? `<div style="margin-top:20px;padding-top:14px;border-top:1px solid var(--border-subtle);color:var(--text-secondary);font-size:14px;white-space:pre-line;">${escapeHtml(chapter.author_note)}</div>`
    : '';

  const nextEndBtn = nextChapter
    ? `<a class="btn btn-primary" href="${escapeAttr(buildReaderUrl(nextChapter, { type: 'novel' }, 1))}">下一章：第 ${escapeHtml(nextChapter.chapter_num)} 話 ${escapeHtml(nextChapter.title || '')}</a>`
    : `<a class="btn btn-ghost" href="${escapeAttr(buildWorkUrl(work.work_id))}">已至最新章節，返回作品頁</a>`;

  stageEl.innerHTML = `
    <article class="novel-wrap" id="novelWrap">
      <h1 style="margin:0 0 18px;font-size:22px;line-height:1.4;">第 ${escapeHtml(chapter.chapter_num || '')} 話 ${escapeHtml(chapter.title || '')}</h1>
      <div id="novelBody">${bodyHtml}</div>
      ${noteHtml}
    </article>
    <div class="chapter-end-box">
      <div style="font-weight:700;font-size:15px;">本章閱讀完畢</div>
      <div style="display:flex;flex-wrap:wrap;gap:10px;">
        ${nextEndBtn}
        <a class="btn btn-sm btn-ghost" href="${escapeAttr(buildWorkUrl(work.work_id))}">章節列表</a>
      </div>
    </div>
  `;

  const wrapEl = stageEl.querySelector('#novelWrap');
  applyNovelStyle(wrapEl);
  renderControls();

  wrapEl?.addEventListener('click', () => {
    setChromeVisible(!chromeVisible);
  });

  window.addEventListener('scroll', () => {
    persistProgress();
  }, { passive: true });

  persistProgress();
}
