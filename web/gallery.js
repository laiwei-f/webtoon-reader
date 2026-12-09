/**
 * 漫流 ScrollToon 画廊与阅读进度持久化引擎 (IndexedDB + localStorage)
 */
(function (global) {
  'use strict';

  const DB_NAME = 'scrolltoon_library_v1';
  const DB_VERSION = 1;
  const STORE_COMICS = 'comics';
  const STORE_FILES = 'comic_files';
  const LS_GALLERY_KEY = 'scrolltoon_gallery_meta_v1';

  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(STORE_COMICS)) {
            db.createObjectStore(STORE_COMICS, { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains(STORE_FILES)) {
            db.createObjectStore(STORE_FILES, { keyPath: 'comicId' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (_) {
        resolve(null);
      }
    });
    return dbPromise;
  }

  function readLocalFallback() {
    try {
      const raw = localStorage.getItem(LS_GALLERY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function writeLocalFallback(list) {
    try {
      const compact = list.slice(0, 60).map((item) => ({ ...item }));
      localStorage.setItem(LS_GALLERY_KEY, JSON.stringify(compact));
    } catch (_) {
      // 如果封面占用超出 localStorage 配额，去掉封面再存一次
      try {
        const noCover = list.slice(0, 60).map((item) => ({ ...item, coverDataUrl: '' }));
        localStorage.setItem(LS_GALLERY_KEY, JSON.stringify(noCover));
      } catch (__) {}
    }
  }

  function txPromise(db, storeNames, mode, fn) {
    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(storeNames, mode);
        const result = fn(tx);
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction error'));
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
      } catch (err) {
        reject(err);
      }
    });
  }

  function reqPromise(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function listComics() {
    const db = await openDb();
    let list = [];
    if (db) {
      try {
        const tx = db.transaction([STORE_COMICS], 'readonly');
        const store = tx.objectStore(STORE_COMICS);
        list = await reqPromise(store.getAll());
      } catch (_) {
        list = readLocalFallback();
      }
    } else {
      list = readLocalFallback();
    }
    list.sort((a, b) => (b.lastReadAt || b.addedAt || 0) - (a.lastReadAt || a.addedAt || 0));
    return list;
  }

  async function getComic(comicId) {
    if (!comicId) return null;
    const db = await openDb();
    if (db) {
      try {
        const tx = db.transaction([STORE_COMICS], 'readonly');
        const res = await reqPromise(tx.objectStore(STORE_COMICS).get(comicId));
        if (res) return res;
      } catch (_) {}
    }
    return readLocalFallback().find((c) => c.id === comicId) || null;
  }

  async function saveComicRecord(record) {
    const db = await openDb();
    if (db) {
      try {
        await txPromise(db, [STORE_COMICS], 'readwrite', (tx) => {
          tx.objectStore(STORE_COMICS).put(record);
        });
      } catch (_) {}
    }
    const all = readLocalFallback().filter((c) => c.id !== record.id);
    all.unshift(record);
    writeLocalFallback(all);
    return record;
  }

  async function upsertComicFromSession({ id, title, sourceType, chapters, filesWithPaths, coverDataUrl }) {
    const existing = await getComic(id);
    const now = Date.now();
    const totalPages = chapters.reduce((acc, ch) => acc + ch.pages.length, 0);

    let hasCachedFiles = existing ? Boolean(existing.hasCachedFiles) : false;
    if (sourceType === 'demo') {
      hasCachedFiles = true;
    } else if (Array.isArray(filesWithPaths) && filesWithPaths.length > 0) {
      const db = await openDb();
      if (db) {
        try {
          const serializableEntries = filesWithPaths.map((item) => ({
            relPath: item.relPath,
            name: item.file.name,
            file: item.file
          }));
          await txPromise(db, [STORE_FILES], 'readwrite', (tx) => {
            tx.objectStore(STORE_FILES).put({
              comicId: id,
              updatedAt: now,
              entries: serializableEntries
            });
          });
          hasCachedFiles = true;
        } catch (_) {
          // 超出浏览器存储配额时保留画廊条目与进度，仅标记需重新选择文件
          hasCachedFiles = false;
        }
      }
    }

    const record = {
      id,
      title,
      sourceType,
      coverDataUrl: coverDataUrl || (existing && existing.coverDataUrl) || '',
      chapterCount: chapters.length,
      totalPages,
      lastChapterIndex:
        existing && typeof existing.lastChapterIndex === 'number' && existing.lastChapterIndex < chapters.length
          ? existing.lastChapterIndex
          : 0,
      lastChapterTitle:
        existing && existing.lastChapterTitle
          ? existing.lastChapterTitle
          : (chapters[0] && chapters[0].title) || '',
      lastPageIndex: existing && typeof existing.lastPageIndex === 'number' ? existing.lastPageIndex : 0,
      lastPageTotal:
        existing && typeof existing.lastPageTotal === 'number'
          ? existing.lastPageTotal
          : (chapters[0] && chapters[0].pages.length) || 0,
      lastPageOffsetRatio:
        existing && typeof existing.lastPageOffsetRatio === 'number' ? existing.lastPageOffsetRatio : 0,
      lastScrollRatio: existing && typeof existing.lastScrollRatio === 'number' ? existing.lastScrollRatio : 0,
      chapterProgress: (existing && existing.chapterProgress) || {},
      hasCachedFiles,
      addedAt: (existing && existing.addedAt) || now,
      lastReadAt: now
    };

    await saveComicRecord(record);
    return record;
  }

  async function updateComicCover(comicId, coverDataUrl) {
    if (!comicId || !coverDataUrl) return;
    const existing = await getComic(comicId);
    if (!existing) return;
    if (existing.coverDataUrl === coverDataUrl) return;
    existing.coverDataUrl = coverDataUrl;
    await saveComicRecord(existing);
  }

  async function updateComicProgress(comicId, patch) {
    if (!comicId) return null;
    const existing = await getComic(comicId);
    if (!existing) return null;

    const now = Date.now();
    const chapterProgress = { ...(existing.chapterProgress || {}) };
    if (patch.chapterKey) {
      chapterProgress[patch.chapterKey] = {
        ratio: Math.max(0, Math.min(1, patch.scrollRatio || 0)),
        pageIndex: Math.max(0, patch.pageIndex || 0),
        pageOffsetRatio: Math.max(0, Math.min(1, patch.pageOffsetRatio || 0)),
        updatedAt: now
      };
    }

    const updated = {
      ...existing,
      lastChapterIndex: typeof patch.chapterIndex === 'number' ? patch.chapterIndex : existing.lastChapterIndex,
      lastChapterTitle: patch.chapterTitle || existing.lastChapterTitle,
      lastPageIndex: typeof patch.pageIndex === 'number' ? patch.pageIndex : existing.lastPageIndex,
      lastPageTotal: typeof patch.pageTotal === 'number' ? patch.pageTotal : existing.lastPageTotal,
      lastPageOffsetRatio:
        typeof patch.pageOffsetRatio === 'number'
          ? Math.max(0, Math.min(1, patch.pageOffsetRatio))
          : existing.lastPageOffsetRatio || 0,
      lastScrollRatio:
        typeof patch.scrollRatio === 'number'
          ? Math.max(0, Math.min(1, patch.scrollRatio))
          : existing.lastScrollRatio,
      chapterProgress,
      lastReadAt: now
    };

    await saveComicRecord(updated);
    return updated;
  }

  async function loadComicFiles(comicId) {
    const db = await openDb();
    if (!db) return null;
    try {
      const tx = db.transaction([STORE_FILES], 'readonly');
      const data = await reqPromise(tx.objectStore(STORE_FILES).get(comicId));
      if (!data || !Array.isArray(data.entries) || data.entries.length === 0) return null;
      return data.entries.map((entry) => ({
        file: entry.file,
        relPath: entry.relPath || entry.name
      }));
    } catch (_) {
      return null;
    }
  }

  async function deleteComic(comicId) {
    const db = await openDb();
    if (db) {
      try {
        await txPromise(db, [STORE_COMICS, STORE_FILES], 'readwrite', (tx) => {
          tx.objectStore(STORE_COMICS).delete(comicId);
          tx.objectStore(STORE_FILES).delete(comicId);
        });
      } catch (_) {}
    }
    const remaining = readLocalFallback().filter((c) => c.id !== comicId);
    writeLocalFallback(remaining);
  }

  async function clearAll() {
    const db = await openDb();
    if (db) {
      try {
        await txPromise(db, [STORE_COMICS, STORE_FILES], 'readwrite', (tx) => {
          tx.objectStore(STORE_COMICS).clear();
          tx.objectStore(STORE_FILES).clear();
        });
      } catch (_) {}
    }
    writeLocalFallback([]);
  }

  async function generateCoverFromBlob(blob) {
    if (!blob) return '';
    let url = '';
    try {
      url = URL.createObjectURL(blob);
      const img = new Image();
      img.decoding = 'async';
      await new Promise((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Image load failed'));
        img.src = url;
      });

      const targetW = 360;
      const targetH = 540;
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#111827';
      ctx.fillRect(0, 0, targetW, targetH);

      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      if (srcW > 0 && srcH > 0) {
        // 条漫通常很长，取顶部区域铺满封面，若较扁则等比居中裁切
        const targetAspect = targetW / targetH;
        const srcAspect = srcW / srcH;
        let sx = 0;
        let sy = 0;
        let sw = srcW;
        let sh = srcH;
        if (srcAspect < targetAspect) {
          sh = Math.min(srcH, Math.round(srcW / targetAspect));
        } else {
          sw = Math.min(srcW, Math.round(srcH * targetAspect));
          sx = Math.round((srcW - sw) / 2);
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
      }

      return canvas.toDataURL('image/jpeg', 0.82);
    } catch (_) {
      return '';
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  }

  function formatRelativeTime(ts) {
    if (!ts) return '未知时间';
    const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diffSec < 60) return '刚刚';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
    if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)} 天前`;
    const d = new Date(ts);
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }

  global.ScrollToonGallery = {
    openDb,
    listComics,
    getComic,
    upsertComicFromSession,
    updateComicCover,
    updateComicProgress,
    loadComicFiles,
    deleteComic,
    clearAll,
    generateCoverFromBlob,
    formatRelativeTime
  };
})(window);
