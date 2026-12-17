import {
  getUserPrefs,
  updateUserPrefs,
  saveReadingProgress,
  buildReaderUrl,
  buildWorkUrl,
  escapeHtml,
  escapeAttr
} from './store.js';

function isSogdianWork(work) {
  const hay = `${work?.work_id || ''} ${work?.title || ''}`.toLowerCase();
  return hay.includes('sogdian') || hay.includes('粟特');
}

function resolveInitialMode(work, prefs) {
  if (prefs.comicMode && prefs.comicMode !== 'auto') {
    return prefs.comicMode;
  }
  const workDefault = String(work?.default_mode || '').toLowerCase();
  if (workDefault === 'vertical' || workDefault === 'ltr' || workDefault === 'rtl') {
    return workDefault;
  }
  if (String(work?.type || '').toLowerCase() === 'webtoon') {
    return 'vertical';
  }
  return 'rtl';
}

function resolveInitialDirection(work, prefs) {
  if (prefs.pageDirection && prefs.pageDirection !== 'auto') {
    return prefs.pageDirection;
  }
  const workDefault = String(work?.default_mode || '').toLowerCase();
  if (workDefault === 'ltr' || workDefault === 'rtl') {
    return workDefault;
  }
  if (isSogdianWork(work)) {
    return 'rtl';
  }
  return 'rtl';
}

export async function initComicReader({ payload, pageParam = 1 }) {
  const work = payload?.work || {};
  const chapter = payload?.chapter || {};
  const pages = Array.isArray(payload?.pages) ? payload.pages : [];
  const nextChapter = payload?.nextChapter || null;
  const prevChapter = payload?.prevChapter || null;

  const prefs = getUserPrefs();
  let mode = resolveInitialMode(work, prefs);
  let direction = resolveInitialDirection(work, prefs);
  let currentPage = Math.min(Math.max(1, Number(pageParam) || 1), Math.max(1, pages.length));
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

  document.title = `${work.title || '漫畫'} 第 ${chapter.chapter_num || ''} 話 — 閱讀器`;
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

  function toggleChrome() {
    setChromeVisible(!chromeVisible);
  }

  function persistProgress(scrollRatio = 0) {
    if (!work.work_id || !chapter.chapter_id) return;
    saveReadingProgress({
      workId: work.work_id,
      workTitle: work.title || '',
      workType: work.type || 'manga',
      chapterId: chapter.chapter_id,
      chapterNum: chapter.chapter_num ?? '',
      chapterTitle: chapter.title || '',
      pageNum: currentPage,
      scrollRatio,
      mode,
      direction
    });
  }

  function syncUrlPage(pNum) {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('p', String(pNum));
      window.history.replaceState({}, '', url.toString());
    } catch {
    }
  }

  function preloadAround(indexZeroBased) {
    const indices = [indexZeroBased + 1, indexZeroBased + 2, indexZeroBased - 1];
    for (const idx of indices) {
      if (idx >= 0 && idx < pages.length) {
        const src = pages[idx]?.image_url;
        if (src) {
          const pre = new Image();
          pre.decoding = 'async';
          pre.src = src;
        }
      }
    }
  }

  function renderChapterEndBlock() {
    const noteHtml = chapter.author_note
      ? `<div style="white-space:pre-line;color:var(--text-secondary);font-size:14px;">${escapeHtml(chapter.author_note)}</div>`
      : '';
    const nextBtnHtml = nextChapter
      ? `<a class="btn btn-primary" href="${escapeAttr(buildReaderUrl(nextChapter, work, 1))}">下一話：第 ${escapeHtml(nextChapter.chapter_num)} 話 ${escapeHtml(nextChapter.title || '')}</a>`
      : `<a class="btn btn-ghost" href="${escapeAttr(buildWorkUrl(work.work_id))}">已至最新話，返回作品頁</a>`;
    const prevBtnHtml = prevChapter
      ? `<a class="btn btn-sm btn-ghost" href="${escapeAttr(buildReaderUrl(prevChapter, work, 1))}">上一話</a>`
      : '';
    return `
      <div class="chapter-end-box">
        <div style="font-weight:700;font-size:15px;">本章閱讀完畢</div>
        ${noteHtml}
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:4px;">
          ${nextBtnHtml}
          ${prevBtnHtml}
          <a class="btn btn-sm btn-ghost" href="${escapeAttr(buildWorkUrl(work.work_id))}">章節列表</a>
        </div>
      </div>
    `;
  }

  function updateBars() {
    if (topControlsEl) {
      topControlsEl.innerHTML = `
        <button type="button" class="btn btn-sm" id="btnSwitchMode">${mode === 'vertical' ? '切頁漫' : '切條漫'}</button>
        ${mode !== 'vertical'
          ? `<button type="button" class="btn btn-sm btn-ghost" id="btnSwitchDir">${direction === 'rtl' ? '右翻左' : '左翻右'}</button>`
          : ''}
        <button type="button" class="btn btn-sm btn-ghost" id="btnShareChapter">分享</button>
      `;
      topControlsEl.querySelector('#btnSwitchMode')?.addEventListener('click', (e) => {
        e.stopPropagation();
        mode = mode === 'vertical' ? 'paged' : 'vertical';
        updateUserPrefs({ comicMode: mode });
        renderStage();
      });
      topControlsEl.querySelector('#btnSwitchDir')?.addEventListener('click', (e) => {
        e.stopPropagation();
        direction = direction === 'rtl' ? 'ltr' : 'rtl';
        updateUserPrefs({ pageDirection: direction });
        renderStage();
      });
      topControlsEl.querySelector('#btnShareChapter')?.addEventListener('click', async (e) => {
        e.stopPropagation();
        const deepLink = `${window.location.origin}${buildReaderUrl(chapter, work, currentPage)}`;
        try {
          await navigator.clipboard.writeText(deepLink);
          e.currentTarget.textContent = '已複製';
          setTimeout(() => { if (e.currentTarget) e.currentTarget.textContent = '分享'; }, 1500);
        } catch {
          window.prompt('複製本話深連結：', deepLink);
        }
      });
    }
    if (bottomLeftEl) {
      if (mode === 'vertical') {
        bottomLeftEl.innerHTML = `
          <span class="tag tag-accent">條漫直式捲動</span>
          <span style="font-size:12px;color:var(--text-secondary);">第 ${currentPage} / ${Math.max(1, pages.length)} 頁</span>
        `;
      } else {
        bottomLeftEl.innerHTML = `
          <span class="tag tag-accent">${direction === 'rtl' ? '頁漫・右翻左' : '頁漫・左翻右'}</span>
          <span style="font-size:12px;color:var(--text-secondary);">第 ${currentPage} / ${Math.max(1, pages.length)} 頁</span>
        `;
      }
    }
    if (bottomRightEl) {
      if (mode === 'vertical') {
        bottomRightEl.innerHTML = nextChapter
          ? `<a class="btn btn-sm btn-primary" href="${escapeAttr(buildReaderUrl(nextChapter, work, 1))}">下一話</a>`
          : `<a class="btn btn-sm btn-ghost" href="${escapeAttr(buildWorkUrl(work.work_id))}">回作品頁</a>`;
      } else {
        bottomRightEl.innerHTML = `
          <button type="button" class="btn btn-sm" id="btnPrevPage">上一頁</button>
          <button type="button" class="btn btn-sm btn-primary" id="btnNextPage">下一頁</button>
        `;
        bottomRightEl.querySelector('#btnPrevPage')?.addEventListener('click', (e) => {
          e.stopPropagation();
          stepPage(-1);
        });
        bottomRightEl.querySelector('#btnNextPage')?.addEventListener('click', (e) => {
          e.stopPropagation();
          stepPage(1);
        });
      }
    }
  }

  let observer = null;

  function setupVerticalObserver() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    const slots = stageEl.querySelectorAll('.comic-page-slot[data-page]');
    if (!slots.length) return;
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const pNum = Number(entry.target.getAttribute('data-page') || 1);
            currentPage = pNum;
            preloadAround(pNum - 1);
            persistProgress(currentPage / Math.max(1, pages.length));
            syncUrlPage(currentPage);
            updateBars();
          }
        }
      },
      { rootMargin: '240px 0px 240px 0px', threshold: 0.25 }
    );
    slots.forEach((slot) => observer.observe(slot));
  }

  function stepPage(delta) {
    if (pages.length === 0) return;
    const next = currentPage + delta;
    if (next < 1) {
      if (prevChapter) {
        window.location.href = buildReaderUrl(prevChapter, work, 1);
      }
      return;
    }
    if (next > pages.length) {
      if (nextChapter) {
        window.location.href = buildReaderUrl(nextChapter, work, 1);
      }
      return;
    }
    currentPage = next;
    renderPagedView();
  }

  function renderVerticalView() {
    const html = pages
      .map((p, idx) => {
        const pageNum = idx + 1;
        const w = Number(p.width || 0);
        const h = Number(p.height || 0);
        const ratioStyle = w > 0 && h > 0 ? `aspect-ratio: ${w} / ${h};` : 'min-height: 260px;';
        const loadAttr = idx <= 2 ? 'eager' : 'lazy';
        return `
          <div class="comic-page-slot" data-page="${pageNum}" style="${ratioStyle}">
            <img src="${escapeAttr(p.image_url)}" alt="${escapeAttr(p.alt_text || `第 ${pageNum} 頁`)}" loading="${loadAttr}" decoding="async" />
          </div>
        `;
      })
      .join('');
    stageEl.innerHTML = `
      <div class="comic-vertical-wrap" id="verticalWrap">${html}</div>
      ${renderChapterEndBlock()}
    `;
    stageEl.querySelector('#verticalWrap')?.addEventListener('click', () => {
      toggleChrome();
    });
    setupVerticalObserver();
    preloadAround(currentPage - 1);
    if (currentPage > 1) {
      const targetSlot = stageEl.querySelector(`.comic-page-slot[data-page="${currentPage}"]`);
      if (targetSlot) {
        targetSlot.scrollIntoView({ behavior: 'instant' });
      }
    }
  }

  function renderPagedView() {
    if (pages.length === 0) {
      stageEl.innerHTML = `<div class="empty-state" style="margin-top:48px;">此章節尚無頁面圖片。</div>${renderChapterEndBlock()}`;
      return;
    }
    const pageObj = pages[currentPage - 1] || pages[0];
    const isEnd = currentPage >= pages.length;
    stageEl.innerHTML = `
      <div class="comic-paged-wrap" id="pagedWrap">
        <img src="${escapeAttr(pageObj.image_url)}" alt="${escapeAttr(pageObj.alt_text || `第 ${currentPage} 頁`)}" decoding="async" />
      </div>
      ${isEnd ? renderChapterEndBlock() : ''}
    `;
    const wrap = stageEl.querySelector('#pagedWrap');
    if (wrap) {
      wrap.addEventListener('click', (e) => {
        const rect = wrap.getBoundingClientRect();
        const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
        if (relX >= 0.32 && relX <= 0.68) {
          toggleChrome();
          return;
        }
        const clickedRight = relX > 0.68;
        if (direction === 'rtl') {
          stepPage(clickedRight ? -1 : 1);
        } else {
          stepPage(clickedRight ? 1 : -1);
        }
      });
    }
    preloadAround(currentPage - 1);
    persistProgress(currentPage / Math.max(1, pages.length));
    syncUrlPage(currentPage);
    updateBars();
  }

  function renderStage() {
    updateBars();
    if (pages.length === 0) {
      stageEl.innerHTML = `<div class="empty-state" style="margin-top:48px;">此章節尚無漫畫頁面。</div>${renderChapterEndBlock()}`;
      return;
    }
    if (mode === 'vertical') {
      renderVerticalView();
    } else {
      renderPagedView();
    }
  }

  window.addEventListener('keydown', (e) => {
    if (mode === 'vertical') return;
    if (e.key === 'ArrowRight') {
      stepPage(direction === 'rtl' ? -1 : 1);
    } else if (e.key === 'ArrowLeft') {
      stepPage(direction === 'rtl' ? 1 : -1);
    }
  });

  renderStage();
  persistProgress(currentPage / Math.max(1, pages.length));
}
