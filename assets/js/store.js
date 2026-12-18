const STORE_PREFIX = 'mello_press_v1_';
const CACHE_DATA_KEY = `${STORE_PREFIX}public_cache`;
const PROGRESS_KEY = `${STORE_PREFIX}reading_progress`;
const PREFS_KEY = `${STORE_PREFIX}user_prefs`;

const DEFAULT_SETTINGS = {
  site_title: 'A_MEDIA0108',
  site_subtitle: '漫畫、短篇、專欄與創作實驗室',
  default_theme: 'dark',
  accent_color: '#e5a93c',
  font_preset: 'sans-serif',
  announcement: '',
  nav_links: [
    { label: '首頁', path: '/', enabled: true },
    { label: '作品館', path: '/work.html', enabled: true },
    { label: '廣告牆', path: '/work.html?view=ads', enabled: true },
    { label: '賣場', path: '/work.html?view=shop', enabled: true },
    { label: '會員', path: '/work.html?view=member', enabled: false }
  ],
  cache_version: '1'
};

function readStorageJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeStorageJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
  }
}

export function getUserPrefs() {
  const saved = readStorageJson(PREFS_KEY, {});
  return {
    theme: saved.theme || DEFAULT_SETTINGS.default_theme,
    fontPreset: saved.fontPreset || DEFAULT_SETTINGS.font_preset,
    comicMode: saved.comicMode || 'auto',
    pageDirection: saved.pageDirection || 'auto',
    novelFontSize: Number(saved.novelFontSize || 18),
    novelLineHeight: Number(saved.novelLineHeight || 1.85),
    novelNight: Boolean(saved.novelNight ?? true)
  };
}

export function updateUserPrefs(patch) {
  const next = { ...getUserPrefs(), ...(patch || {}) };
  writeStorageJson(PREFS_KEY, next);
  applyVisualPrefs(next);
  return next;
}

export function applyFavicon(url){ if(!url) return; let l=document.querySelector('link[rel="icon"]'); if(!l){l=document.createElement('link');l.rel='icon';document.head.appendChild(l);} l.href=url; }
export function applyVisualPrefs(prefs = null, settings = null) {
  const p = prefs || getUserPrefs();
  const root = document.documentElement;
  const activeTheme = p.theme || settings?.default_theme || 'dark';
  const activeFont = p.fontPreset || settings?.font_preset || 'sans-serif';
  const accent = settings?.accent_color || '#e5a93c';

  root.setAttribute('data-theme', activeTheme); applyFavicon(settings?.favicon_url);
  root.setAttribute('data-font', activeFont);
  if (/^#[0-9a-fA-F]{3,8}$/.test(accent)) {
    root.style.setProperty('--accent', accent);
  }
}

export function getReadingProgressMap() {
  return readStorageJson(PROGRESS_KEY, {});
}

export function getWorkProgress(workId) {
  if (!workId) return null;
  const map = getReadingProgressMap();
  return map[workId] || null;
}

export function getLatestReadingProgress() {
  const map = getReadingProgressMap();
  const list = Object.values(map).filter((item) => item && item.workId && item.chapterId);
  if (list.length === 0) return null;
  list.sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
  return list[0];
}

export function saveReadingProgress(entry) {
  if (!entry?.workId || !entry?.chapterId) return;
  const map = getReadingProgressMap();
  map[entry.workId] = {
    workId: entry.workId,
    workTitle: entry.workTitle || '',
    workType: entry.workType || 'manga',
    chapterId: entry.chapterId,
    chapterNum: entry.chapterNum ?? '',
    chapterTitle: entry.chapterTitle || '',
    pageNum: Number(entry.pageNum || 1),
    scrollRatio: Number(entry.scrollRatio || 0),
    mode: entry.mode || '',
    direction: entry.direction || '',
    updatedAt: Date.now()
  };
  writeStorageJson(PROGRESS_KEY, map);
}

export function clearCachedPublicData() {
  try {
    window.localStorage.removeItem(CACHE_DATA_KEY);
  } catch {
  }
}

export async function fetchPublicData(options = {}) {
  const { scope = 'all', workId = '', chapterId = '', forceRefresh = false } = options;
  const cacheKey = `${scope}:${workId}:${chapterId}`;
  const stored = readStorageJson(CACHE_DATA_KEY, {});
  const cachedEntry = stored[cacheKey];

  if (!forceRefresh && cachedEntry && cachedEntry.data && Date.now() - cachedEntry.savedAt < 1000 * 60 * 5) {
    try {
      const verRes = await fetch('/api/public-data?scope=settings', { cache: 'default' });
      if (verRes.ok) {
        const verJson = await verRes.json();
        if (verJson?.cacheVersion && verJson.cacheVersion === cachedEntry.data.cacheVersion) {
          return cachedEntry.data;
        }
      }
    } catch {
      return cachedEntry.data;
    }
  }

  const params = new URLSearchParams();
  params.set('scope', scope);
  if (workId) params.set('workId', workId);
  if (chapterId) params.set('chapterId', chapterId);

  const res = await fetch(`/api/public-data?${params.toString()}`, {
    cache: forceRefresh ? 'no-store' : 'default'
  });

  if (!res.ok) {
    if (cachedEntry?.data) {
      return cachedEntry.data;
    }
    throw new Error(`無法載入公開資料 (${res.status})`);
  }

  const json = await res.json();
  if (!json?.ok) {
    if (cachedEntry?.data) {
      return cachedEntry.data;
    }
    throw new Error(json?.error || '公開資料回傳異常');
  }

  stored[cacheKey] = {
    savedAt: Date.now(),
    data: json
  };
  writeStorageJson(CACHE_DATA_KEY, stored);
  return json;
}

export function formatChapterLabel(chapter) {
  const num = chapter?.chapter_num ?? '';
  const unit = String(chapter?.unit || '話').trim() || '話';
  const title = String(chapter?.title || '').trim();
  return `第 ${num} ${unit}${title ? ' ' + title : ''}`;
}

export function buildReaderUrl(chapter, work = null, pageNum = 1) {
  const workType = String(work?.type || chapter?.work_type || 'manga').toLowerCase();
  const rawId = String(chapter?.chapter_id || chapter || '');
  const chId = encodeURIComponent(rawId);
  const pNum = Math.max(1, Number(pageNum || 1));
  const m = rawId.match(/^(.+)-ch(\d+)$/);
  if (m && workType !== 'novel') {
    return `/works/${encodeURIComponent(m[1])}/chapter-${m[2]}/#page-${pNum}`;
  }
  return `/reader.html?chapterId=${chId}&p=${pNum}${workType === 'novel' ? '&mode=novel' : ''}`;
}

export function buildWorkUrl(workId) {
  return `/works/${encodeURIComponent(workId || '')}/`;
}

export function renderSiteHeader(containerEl, settings = {}, activePath = '/') {
  if (!containerEl) return;
  const cfg = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  const navItems = (Array.isArray(cfg.nav_links) ? cfg.nav_links : DEFAULT_SETTINGS.nav_links).map(i=>({...i,path:{'/work':'/work.html','/ads':'/work.html?view=ads','/shop':'/work.html?view=shop','/member':'/work.html?view=member'}[i.path]||i.path}));
  const prefs = getUserPrefs();
  const isLight = prefs.theme === 'light';

  const announcementHtml = cfg.announcement
    ? `<div class="site-announcement">${escapeHtml(cfg.announcement)}</div>`
    : '';

  const linksHtml = navItems
    .filter((item) => item && item.enabled !== false && item.path)
    .map((item) => {
      const normalizedPath = item.path === '/' ? '/' : item.path.replace(/\/+$/, '');
      const currentNorm = activePath === '/' ? '/' : activePath.replace(/\/+$/, '');
      const activeClass = normalizedPath === currentNorm ? 'is-active' : '';
      return `<a class="nav-link ${activeClass}" href="${escapeAttr(item.path)}">${escapeHtml(item.label || item.path)}</a>`;
    })
    .join('');

  containerEl.innerHTML = `
    ${announcementHtml}
    <header class="site-header">
      <div class="container site-header-inner">
        <a class="brand-mark" href="/">
          <span class="brand-title">${escapeHtml(cfg.site_title)}</span>
          <span class="brand-subtitle">${escapeHtml(cfg.site_subtitle)}</span>
        </a>
        <nav class="site-nav" aria-label="主導覽">${linksHtml}</nav>
        <div class="header-actions">
          <button type="button" class="btn btn-sm btn-ghost" id="btnToggleTheme">${isLight ? '深色模式' : '淺色模式'}</button>
          
        </div>
      </div>
    </header>
  `;

  const themeBtn = containerEl.querySelector('#btnToggleTheme');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const current = getUserPrefs();
      const nextTheme = current.theme === 'light' ? 'dark' : 'light';
      updateUserPrefs({ theme: nextTheme });
      themeBtn.textContent = nextTheme === 'light' ? '深色模式' : '淺色模式';
    });
  }
}

export function renderSiteFooter(containerEl, settings = {}) {
  if (!containerEl) return;
  const cfg = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  containerEl.innerHTML = `
    <footer class="site-footer">
      <div class="container site-footer-inner">
        <span>${escapeHtml(cfg.site_title)} · 個人出版系統</span>
        <span>
          <a href="/ads" style="margin-right:14px;">廣告看板</a>
          <a href="/shop" style="margin-right:14px;">作品賣場</a>
          
        </span>
      </div>
    </footer>
  `;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeAttr(str) {
  return escapeHtml(str);
}

export const extensionsShell = {
  async loginMember(_credentials = {}) {
    return { ok: false, unimplemented: true, message: '會員登入介面已預留，尚未啟用' };
  },
  async createPaymentIntent(_payload = {}) {
    return { ok: false, unimplemented: true, message: '付款空殼介面已預留，第一版不自建金流' };
  },
  async submitComment(_payload = {}) {
    return { ok: false, unimplemented: true, message: '留言空殼介面已預留，尚未啟用' };
  }
};

// A_MEDIA0108 以 Impact 字體呈現
(function wrapBrand() {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => n.nodeValue.includes('A_MEDIA0108') && !['SCRIPT','STYLE','TEXTAREA','INPUT'].includes(n.parentNode.tagName) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach((node) => {
    const frag = document.createDocumentFragment();
    node.nodeValue.split('A_MEDIA0108').forEach((part, i, arr) => {
      frag.appendChild(document.createTextNode(part));
      if (i < arr.length - 1) {
        const span = document.createElement('span');
        span.className = 'brand-impact';
        span.textContent = 'A_MEDIA0108';
        frag.appendChild(span);
      }
    });
    node.parentNode.replaceChild(frag, node);
  });
})();
