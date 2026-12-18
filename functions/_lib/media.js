import crypto from 'node:crypto';

const GITHUB_API_BASE = 'https://api.github.com';

function sanitizeSegment(input, fallback = 'item') {
  const cleaned = String(input || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

export function getMediaProviderConfig() {
  const provider = String(process.env.MEDIA_PROVIDER || 'github').toLowerCase();
  if (provider === 'r2') {
    return {
      provider: 'r2',
      publicBaseUrl: String(process.env.R2_PUBLIC_BASE_URL || '').replace(/\/+$/, '')
    };
  }

  const owner = process.env.MEDIA_GITHUB_OWNER;
  const repo = process.env.MEDIA_GITHUB_REPO;
  const token = process.env.MEDIA_GITHUB_TOKEN;
  const branch = process.env.MEDIA_GITHUB_BRANCH || 'main';

  if (!owner || !repo || !token) {
    throw new Error('缺少圖床 GitHub 環境變數（MEDIA_GITHUB_OWNER、MEDIA_GITHUB_REPO、MEDIA_GITHUB_TOKEN）');
  }

  return {
    provider: 'github',
    owner,
    repo,
    token,
    branch
  };
}

export function buildMediaPath({ scope = 'comics', workId = 'misc', chapterId = '', fileName = '' }) {
  const safeScope = sanitizeSegment(scope, 'comics');
  const safeWork = sanitizeSegment(workId, 'misc');
  const safeChapter = chapterId ? sanitizeSegment(chapterId, 'ch') : '';
  const stamp = Date.now().toString(36);
  const rand = crypto.randomBytes(3).toString('hex');
  const extMatch = String(fileName || '').toLowerCase().match(/\.(webp|png|jpg|jpeg|gif)$/);
  const ext = extMatch ? extMatch[1] : 'webp';

  const parts = [safeScope, safeWork];
  if (safeChapter) {
    parts.push(safeChapter);
  }
  parts.push(`${stamp}-${rand}.${ext}`);
  return parts.join('/');
}

export function buildJsDelivrUrl(owner, repo, branch, filePath) {
  const cleanPath = String(filePath || '').replace(/^\/+/, '');
  return `https://cdn.jsdelivr.net/gh/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}@${encodeURIComponent(branch)}/${cleanPath}`;
}

export async function uploadImageToMediaStore({
  base64Data,
  fileName = 'page.webp',
  scope = 'comics',
  workId = 'misc',
  chapterId = '',
  commitMessage = ''
}) {
  if (!base64Data || typeof base64Data !== 'string') {
    throw new Error('缺少圖片資料 base64Data');
  }

  const cleanBase64 = base64Data.includes(',')
    ? base64Data.split(',').pop().trim()
    : base64Data.trim();

  if (!cleanBase64) {
    throw new Error('圖片 Base64 內容為空');
  }

  const cfg = getMediaProviderConfig();
  if (cfg.provider !== 'github') {
    throw new Error(`目前尚未啟用 ${cfg.provider} 上傳器實作，請設定 MEDIA_PROVIDER=github`);
  }

  const filePath = buildMediaPath({ scope, workId, chapterId, fileName });
  const endpoint = `${GITHUB_API_BASE}/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${filePath}`;

  let existingSha = null;
  const checkRes = await fetch(`${endpoint}?ref=${encodeURIComponent(cfg.branch)}`, {
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'a-media0108-comics-site',
      'X-GitHub-Api-Version': '2022-11-28'
    }
  });
  if (checkRes.ok) {
    const existingJson = await checkRes.json();
    existingSha = existingJson?.sha || null;
  }

  const message = commitMessage || `upload ${filePath}`;
  const putBody = {
    message,
    content: cleanBase64,
    branch: cfg.branch,
    ...(existingSha ? { sha: existingSha } : {})
  };

  const putRes = await fetch(endpoint, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'a-media0108-comics-site',
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28'
    },
    body: JSON.stringify(putBody)
  });

  if (!putRes.ok) {
    const errText = await putRes.text();
    throw new Error(`圖床 GitHub 上傳失敗 (${putRes.status}): ${errText}`);
  }

  const resultJson = await putRes.json();
  const cdnUrl = buildJsDelivrUrl(cfg.owner, cfg.repo, cfg.branch, filePath);
  const rawUrl = resultJson?.content?.download_url || '';

  return {
    provider: 'github',
    path: filePath,
    url: cdnUrl,
    cdn_url: cdnUrl,
    raw_url: rawUrl,
    sha: resultJson?.content?.sha || ''
  };
}
