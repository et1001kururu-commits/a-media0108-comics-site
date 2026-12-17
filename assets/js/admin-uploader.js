import { escapeHtml, escapeAttr } from './store.js';

function naturalCompare(a, b) {
  return String(a || '').localeCompare(String(b || ''), undefined, { numeric: true, sensitivity: 'base' });
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`讀取檔案失敗：${file.name}`));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('圖片解碼失敗，請確認檔案格式'));
    img.src = src;
  });
}

async function convertFileToWebp(file, workType = 'manga') {
  const isWebtoon = String(workType || '').toLowerCase() === 'webtoon';
  const maxWidth = isWebtoon ? 1200 : 1600;
  const quality = isWebtoon ? 0.82 : 0.85;
  const dataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(dataUrl);
  const origW = img.naturalWidth || img.width || 1;
  const origH = img.naturalHeight || img.height || 1;
  let targetW = origW;
  let targetH = origH;
  if (origW > maxWidth) {
    targetW = maxWidth;
    targetH = Math.max(1, Math.round((origH * maxWidth) / origW));
  }
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('瀏覽器不支援 Canvas 2D 轉檔');
  ctx.drawImage(img, 0, 0, targetW, targetH);
  let webpDataUrl = '';
  try {
    webpDataUrl = canvas.toDataURL('image/webp', quality);
  } catch {
    webpDataUrl = '';
  }
  if (!webpDataUrl || !webpDataUrl.startsWith('data:image/webp')) {
    webpDataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  const baseName = String(file.name || 'page').replace(/\.[^.]+$/, '');
  return { base64Data: webpDataUrl, fileName: `${baseName}.webp`, width: targetW, height: targetH };
}

export function createUploaderController({ dropZoneEl, fileInputEl, pickBtnEl, startBtnEl, queueListEl, getWorkId, getWorkType, onStatus }) {
  let queue = [];
  let draggedIndex = null;

  function setStatus(msg, isErr = false) {
    if (typeof onStatus === 'function') onStatus(msg, isErr);
  }

  function formatItemStatus(item) {
    if (item.status === 'uploaded') return `已上傳 (${item.progress}%)`;
    if (item.status === 'uploading') return `上傳中 (${item.progress}%)`;
    if (item.status === 'converting') return '轉 WebP 中...';
    if (item.status === 'error') return `失敗：${item.error || '請重試'}`;
    return '待處理';
  }

  function renderQueue() {
    if (!queueListEl) return;
    if (queue.length === 0) {
      queueListEl.innerHTML = '';
      return;
    }
    queueListEl.innerHTML = queue.map((item, idx) => `
      <div class="upload-queue-item" draggable="true" data-idx="${idx}">
        <div style="min-width:0;flex:1;">
          <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">#${idx + 1} ${escapeHtml(item.name)}</div>
          <div style="font-size:11px;color:${item.status === 'error' ? 'var(--danger)' : 'var(--text-muted)'};">
            ${escapeHtml(formatItemStatus(item))}${item.width && item.height ? `・${item.width}x${item.height}` : ''}
          </div>
        </div>
        <div style="display:flex;gap:4px;flex-shrink:0;">
          <button type="button" class="btn btn-sm btn-ghost btn-q-up" data-idx="${idx}">上</button>
          <button type="button" class="btn btn-sm btn-ghost btn-q-down" data-idx="${idx}">下</button>
          ${item.status === 'error' ? `<button type="button" class="btn btn-sm btn-primary btn-q-retry" data-idx="${idx}">重試</button>` : ''}
          <button type="button" class="btn btn-sm btn-danger btn-q-del" data-idx="${idx}">移除</button>
        </div>
      </div>
    `).join('');
    queueListEl.querySelectorAll('.btn-q-up').forEach((btn) => {
      btn.addEventListener('click', () => moveItem(Number(btn.getAttribute('data-idx')), Number(btn.getAttribute('data-idx')) - 1));
    });
    queueListEl.querySelectorAll('.btn-q-down').forEach((btn) => {
      btn.addEventListener('click', () => moveItem(Number(btn.getAttribute('data-idx')), Number(btn.getAttribute('data-idx')) + 1));
    });
    queueListEl.querySelectorAll('.btn-q-del').forEach((btn) => {
      btn.addEventListener('click', () => {
        queue.splice(Number(btn.getAttribute('data-idx')), 1);
        renderQueue();
      });
    });
    queueListEl.querySelectorAll('.btn-q-retry').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const idx = Number(btn.getAttribute('data-idx'));
        if (queue[idx]) {
          await uploadSingleItem(idx);
          renderQueue();
        }
      });
    });
    queueListEl.querySelectorAll('.upload-queue-item[draggable="true"]').forEach((row) => {
      row.addEventListener('dragstart', () => { draggedIndex = Number(row.getAttribute('data-idx')); });
      row.addEventListener('dragover', (e) => { e.preventDefault(); });
      row.addEventListener('drop', (e) => {
        e.preventDefault();
        const targetIdx = Number(row.getAttribute('data-idx'));
        if (draggedIndex !== null && !Number.isNaN(targetIdx) && draggedIndex !== targetIdx) {
          moveItem(draggedIndex, targetIdx);
        }
        draggedIndex = null;
      });
    });
  }

  function moveItem(fromIdx, toIdx) {
    if (fromIdx < 0 || toIdx < 0 || fromIdx >= queue.length || toIdx >= queue.length || fromIdx === toIdx) return;
    const [moved] = queue.splice(fromIdx, 1);
    queue.splice(toIdx, 0, moved);
    renderQueue();
  }

  function addFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => String(f.type || '').startsWith('image/'));
    if (files.length === 0) return;
    files.sort((a, b) => naturalCompare(a.name, b.name));
    const newItems = files.map((file, i) => ({
      id: `q-${Date.now().toString(36)}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      name: file.name, file, status: 'pending', progress: 0, url: '', width: 0, height: 0, error: ''
    }));
    queue = queue.concat(newItems);
    renderQueue();
    setStatus(`已加入 ${newItems.length} 張圖片，依檔名自然排序`);
  }

  async function uploadSingleItem(idx) {
    const item = queue[idx];
    if (!item) return false;
    try {
      if (!item.url) {
        if (!item.file) throw new Error('缺少原始檔案');
        item.status = 'converting';
        item.progress = 20;
        renderQueue();
        const workType = typeof getWorkType === 'function' ? getWorkType() : 'manga';
        const converted = await convertFileToWebp(item.file, workType);
        item.base64Data = converted.base64Data;
        item.outFileName = converted.fileName;
        item.width = converted.width;
        item.height = converted.height;
      }
      item.status = 'uploading';
      item.progress = 60;
      renderQueue();
      const workId = typeof getWorkId === 'function' ? getWorkId() : 'misc';
      const res = await fetch('/api/admin-upload', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          base64Data: item.base64Data,
          fileName: item.outFileName || item.name,
          scope: 'comics', workId, width: item.width, height: item.height, pageIndex: idx + 1
        })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok || !json.url) throw new Error(json.error || `上傳失敗 (${res.status})`);
      item.url = json.url;
      item.status = 'uploaded';
      item.progress = 100;
      item.error = '';
      item.base64Data = '';
      return true;
    } catch (err) {
      item.status = 'error';
      item.progress = 0;
      item.error = err?.message || '上傳發生錯誤';
      return false;
    }
  }

  async function startUploadAll() {
    if (queue.length === 0) {
      setStatus('請先選擇或拖曳漫畫圖片', true);
      return;
    }
    let successCount = 0;
    let failCount = 0;
    for (let i = 0; i < queue.length; i += 1) {
      if (queue[i].status === 'uploaded' && queue[i].url) {
        successCount += 1;
        continue;
      }
      const ok = await uploadSingleItem(i);
      if (ok) successCount += 1;
      else failCount += 1;
      renderQueue();
    }
    if (failCount > 0) setStatus(`上傳完成：成功 ${successCount} 張、失敗 ${failCount} 張，可點選單張重試`, true);
    else setStatus(`全部 ${successCount} 張圖片已轉 WebP 並上傳完成`);
  }

  if (pickBtnEl && fileInputEl) pickBtnEl.addEventListener('click', () => fileInputEl.click());
  if (fileInputEl) {
    fileInputEl.addEventListener('change', () => {
      if (fileInputEl.files && fileInputEl.files.length > 0) {
        addFiles(fileInputEl.files);
        fileInputEl.value = '';
      }
    });
  }
  if (dropZoneEl) {
    dropZoneEl.addEventListener('dragover', (e) => { e.preventDefault(); dropZoneEl.classList.add('is-dragover'); });
    dropZoneEl.addEventListener('dragleave', () => { dropZoneEl.classList.remove('is-dragover'); });
    dropZoneEl.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZoneEl.classList.remove('is-dragover');
      if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
    });
  }
  if (startBtnEl) startBtnEl.addEventListener('click', () => { startUploadAll(); });

  return {
    setInitialPages(pages = []) {
      queue = (pages || []).map((p, idx) => ({
        id: p.id || `init-${idx}`, name: p.name || `第 ${idx + 1} 頁`, file: null,
        status: 'uploaded', progress: 100, url: p.url || '',
        width: Number(p.width || 0), height: Number(p.height || 0), error: ''
      }));
      renderQueue();
    },
    getQueueCount() { return queue.length; },
    getUploadedPages() {
      return queue
        .filter((item) => item.status === 'uploaded' && item.url)
        .map((item, idx) => ({
          page_num: idx + 1, image_url: item.url,
          width: item.width || '', height: item.height || '',
          alt_text: item.name || `第 ${idx + 1} 頁`
        }));
    }
  };
}

export async function uploadImageFile(file, scope = 'misc') {
  const converted = await convertFileToWebp(file, 'manga');
  const res = await fetch('/api/admin-upload', {
    method: 'POST', cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ base64Data: converted.base64Data, fileName: converted.fileName, scope, workId: scope, width: converted.width, height: converted.height, pageIndex: 1 })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok || !json.url) throw new Error(json.error || `上傳失敗 (${res.status})`);
  return json.url;
}
