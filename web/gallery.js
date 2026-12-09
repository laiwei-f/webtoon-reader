/**
 * 漫流 ScrollToon 画廊与阅读进度持久化引擎 (IndexedDB + localStorage)
 */
(function (global) {
  'use strict';

  const DB_NAME = 'scrolltoon_library_v1';
  const DB_VERSION = 2;
  const STORE_COMICS = 'comics';
  const STORE_FILES = 'comic_files';
  const STORE_COVERS = 'comic_covers';
  const LS_GALLERY_KEY = 'scrolltoon_gallery_meta_v1';

  let dbPromise = null;
  const comicWriteLocks = new Map();

  function withComicLock(comicId, fn) {
    if (!comicId) return fn();
    const prev = comicWriteLocks.get(comicId) || Promise.resolve();
    const next = prev.then(fn, fn);
    const cleanup = next.finally(() => {
      if (comicWriteLocks.get(comicId) === cleanup) {
        comicWriteLocks.delete(comicId);
      }
    });
    comicWriteLocks.set(comicId, cleanup);
    return next;
  }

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
          if (!db.objectStoreNames.contains(STORE_COVERS)) {
            db.createObjectStore(STORE_COVERS, { keyPath: 'comicId' });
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
    let idbList = [];
    let cachedFileKeys = null;

    if (db) {
      try {
        const tx = db.transaction([STORE_COMICS], 'readonly');
        idbList = await reqPromise(tx.objectStore(STORE_COMICS).getAll());
      } catch (_) {
        idbList = readLocalFallback();
      }
      try {
        const txFiles = db.transaction([STORE_FILES], 'readonly');
        const keys = await reqPromise(txFiles.objectStore(STORE_FILES).getAllKeys());
        if (Array.isArray(keys)) {
          cachedFileKeys = new Set(keys);
        }
      } catch (_) {}
    } else {
      idbList = readLocalFallback();
    }

    const invoke = getTauriInvoke();
    let list = idbList;

    if (invoke) {
      try {
        await invoke('get_portable_data_dir');
      } catch (_) {}

      const diskList = await readPortableLibraryList();
      if (diskList && diskList.length > 0) {
        const mergedMap = new Map();
        idbList.forEach((item) => {
          if (item && item.id) mergedMap.set(item.id, item);
        });
        diskList.forEach((diskItem) => {
          if (!diskItem || !diskItem.id) return;
          const prev = mergedMap.get(diskItem.id);
          if (!prev || (diskItem.lastReadAt || 0) >= (prev.lastReadAt || 0)) {
            mergedMap.set(diskItem.id, {
              ...prev,
              ...diskItem,
              hasCachedFiles:
                diskItem.sourceType === 'demo'
                  ? true
                  : cachedFileKeys
                    ? cachedFileKeys.has(diskItem.id)
                    : Boolean(prev && prev.hasCachedFiles)
            });
          }
        });
        list = Array.from(mergedMap.values());
        if (db && list.length > 0) {
          try {
            await txPromise(db, [STORE_COMICS], 'readwrite', (tx) => {
              const store = tx.objectStore(STORE_COMICS);
              list.forEach((rec) => store.put(rec));
            });
          } catch (_) {}
        }
      } else if (diskList === null) {
        // 首次创建或从旧版迁移时，在 data 目录下初始化 library.json
        await writePortableLibraryList(idbList);
      }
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
    await syncPortableLibraryFromStore();
    return record;
  }

  function getTauriInvoke() {
    if (global.__TAURI__ && global.__TAURI__.core && typeof global.__TAURI__.core.invoke === 'function') {
      return global.__TAURI__.core.invoke;
    }
    return null;
  }

  function buildLibraryExportObject(comics) {
    const sorted = [...comics].sort((a, b) => (b.lastReadAt || b.addedAt || 0) - (a.lastReadAt || a.addedAt || 0));
    return {
      app: '漫流 ScrollToon',
      version: 1,
      exportedAt: new Date().toISOString(),
      dataDir: 'data',
      coversDir: 'data/covers',
      totalComics: sorted.length,
      comics: sorted.map((c) => {
        const pct = Math.round((c.lastScrollRatio || 0) * 100);
        return {
          id: c.id,
          title: c.title,
          sourceType: c.sourceType || 'local',
          sourceLocation: c.sourceLocation || '',
          coverFile: c.coverFile || '',
          coverFormat: c.coverFormat || (c.hasCoverBlob ? 'webp' : ''),
          coverWidth: c.coverWidth || 0,
          coverHeight: c.coverHeight || 0,
          isCustomCover: Boolean(c.isCustomCover),
          coverVersion: c.coverVersion || 6,
          hasCoverBlob: Boolean(c.hasCoverBlob),
          chapterCount: c.chapterCount || 0,
          totalPages: c.totalPages || 0,
          lastChapterIndex: c.lastChapterIndex || 0,
          lastChapterTitle: c.lastChapterTitle || '',
          lastPageIndex: c.lastPageIndex || 0,
          lastPageTotal: c.lastPageTotal || 0,
          lastPageOffsetRatio: c.lastPageOffsetRatio || 0,
          lastScrollRatio: c.lastScrollRatio || 0,
          progressPercent: pct,
          chapterProgress: c.chapterProgress || {},
          hasCachedFiles: Boolean(c.hasCachedFiles),
          addedAt: c.addedAt || 0,
          lastReadAt: c.lastReadAt || 0,
          addedAtISO: c.addedAt ? new Date(c.addedAt).toISOString() : '',
          lastReadAtISO: c.lastReadAt ? new Date(c.lastReadAt).toISOString() : ''
        };
      })
    };
  }

  let portableJsonQueue = Promise.resolve();

  function writePortableLibraryList(comics) {
    const invoke = getTauriInvoke();
    if (!invoke) return Promise.resolve('');
    const jsonText = JSON.stringify(buildLibraryExportObject(comics), null, 2);
    portableJsonQueue = portableJsonQueue
      .then(() => invoke('save_portable_library_json', { jsonText }))
      .catch(() => '');
    return portableJsonQueue;
  }

  async function readPortableLibraryList() {
    const invoke = getTauriInvoke();
    if (!invoke) return null;
    try {
      const raw = await invoke('load_portable_library_json');
      if (!raw || !raw.trim()) return null;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
      if (parsed && Array.isArray(parsed.comics)) return parsed.comics;
      return null;
    } catch (_) {
      return null;
    }
  }

  async function syncPortableLibraryFromStore() {
    const invoke = getTauriInvoke();
    if (!invoke) return '';
    const db = await openDb();
    let list = [];
    if (db) {
      try {
        const tx = db.transaction([STORE_COMICS], 'readonly');
        list = await reqPromise(tx.objectStore(STORE_COMICS).getAll());
      } catch (_) {
        list = readLocalFallback();
      }
    } else {
      list = readLocalFallback();
    }
    return writePortableLibraryList(list);
  }

  function detectImageMimeFromBytes(u8) {
    if (!u8 || u8.length < 4) return 'image/webp';
    if (u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47) return 'image/png';
    if (u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) return 'image/jpeg';
    if (u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x38) return 'image/gif';
    if (u8[0] === 0x42 && u8[1] === 0x4d) return 'image/bmp';
    if (
      u8.length >= 12 &&
      u8[0] === 0x52 &&
      u8[1] === 0x49 &&
      u8[2] === 0x46 &&
      u8[3] === 0x46 &&
      u8[8] === 0x57 &&
      u8[9] === 0x45 &&
      u8[10] === 0x42 &&
      u8[11] === 0x50
    ) {
      return 'image/webp';
    }
    if (
      u8.length >= 12 &&
      u8[4] === 0x66 &&
      u8[5] === 0x74 &&
      u8[6] === 0x79 &&
      u8[7] === 0x70 &&
      u8[8] === 0x61 &&
      u8[9] === 0x76 &&
      u8[10] === 0x69
    ) {
      return 'image/avif';
    }
    const head = String.fromCharCode(...u8.slice(0, Math.min(64, u8.length))).toLowerCase();
    if (head.includes('<svg')) return 'image/svg+xml';
    return 'image/webp';
  }

  function detectExtFromBlob(blob, u8) {
    const type = ((blob && blob.type) || '').toLowerCase();
    const mimeMap = {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/jpg': 'jpg',
      'image/webp': 'webp',
      'image/gif': 'gif',
      'image/avif': 'avif',
      'image/bmp': 'bmp',
      'image/svg+xml': 'svg'
    };
    if (mimeMap[type]) return mimeMap[type];
    const sniffed = detectImageMimeFromBytes(u8);
    return mimeMap[sniffed] || 'webp';
  }

  async function savePortableCover(comicId, title, blob) {
    const invoke = getTauriInvoke();
    if (!invoke || !comicId || !blob) return '';
    try {
      const buf = await blob.arrayBuffer();
      const u8 = new Uint8Array(buf);
      const ext = detectExtFromBlob(blob, u8);
      const relPath = await invoke('save_portable_cover', u8, {
        headers: {
          'x-comic-id': encodeURIComponent(comicId),
          'x-comic-title': encodeURIComponent(title || ''),
          'x-cover-ext': ext
        }
      });
      return typeof relPath === 'string' ? relPath : '';
    } catch (_) {
      return '';
    }
  }

  async function loadPortableCover(comicId) {
    const invoke = getTauriInvoke();
    if (!invoke || !comicId) return null;
    try {
      const buf = await invoke('load_portable_cover', { comicId });
      if (!buf || !buf.byteLength) return null;
      const u8 = new Uint8Array(buf);
      return new Blob([buf], { type: detectImageMimeFromBytes(u8) });
    } catch (_) {
      return null;
    }
  }

  async function saveCoverBlob(comicId, blob, title = '') {
    if (!comicId || !blob) return { ok: false, coverFile: '' };
    let idbOk = false;
    const db = await openDb();
    if (db) {
      try {
        await txPromise(db, [STORE_COVERS], 'readwrite', (tx) => {
          tx.objectStore(STORE_COVERS).put({
            comicId,
            blob,
            updatedAt: Date.now()
          });
        });
        idbOk = true;
      } catch (_) {}
    }
    const coverFile = await savePortableCover(comicId, title, blob);
    return { ok: idbOk || Boolean(coverFile), coverFile };
  }

  async function getCoverBlob(comicId) {
    if (!comicId) return null;
    const portableBlob = await loadPortableCover(comicId);
    if (portableBlob) return portableBlob;

    const db = await openDb();
    if (!db) return null;
    try {
      const tx = db.transaction([STORE_COVERS], 'readonly');
      const res = await reqPromise(tx.objectStore(STORE_COVERS).get(comicId));
      return res && res.blob ? res.blob : null;
    } catch (_) {
      return null;
    }
  }

  async function getCoverBlobsMap(comicsList) {
    const map = new Map();
    const db = await openDb();
    if (db) {
      try {
        const tx = db.transaction([STORE_COVERS], 'readonly');
        const rows = await reqPromise(tx.objectStore(STORE_COVERS).getAll());
        if (Array.isArray(rows)) {
          rows.forEach((row) => {
            if (row && row.comicId && row.blob) {
              map.set(row.comicId, row.blob);
            }
          });
        }
      } catch (_) {}
    }

    const invoke = getTauriInvoke();
    if (invoke && Array.isArray(comicsList) && comicsList.length > 0) {
      await Promise.all(
        comicsList.map(async (comic) => {
          if (!comic || !comic.id) return;
          const diskBlob = await loadPortableCover(comic.id);
          if (diskBlob) {
            map.set(comic.id, diskBlob);
          } else if (map.has(comic.id)) {
            const existingBlob = map.get(comic.id);
            if ((existingBlob.type || '').toLowerCase() === 'image/webp') {
              await savePortableCover(comic.id, comic.title, existingBlob);
            }
          }
        })
      );
    }

    return map;
  }

  async function upsertComicFromSession({
    id,
    title,
    sourceType,
    sourceLocation,
    chapters,
    filesWithPaths,
    coverDataUrl,
    coverBlob
  }) {
    return withComicLock(id, async () => {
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

      let hasCoverBlob = existing ? Boolean(existing.hasCoverBlob) : false;
      let coverFile = (existing && existing.coverFile) || '';
      if (coverBlob) {
        const res = await saveCoverBlob(id, coverBlob, title);
        if (res.ok) hasCoverBlob = true;
        if (res.coverFile) coverFile = res.coverFile;
      }

      const record = {
        id,
        title,
        sourceType,
        sourceLocation: sourceLocation || (existing && existing.sourceLocation) || '',
        coverDataUrl: coverDataUrl || (existing && existing.coverDataUrl) || '',
        coverFile,
        coverFormat: (existing && existing.coverFormat) || (hasCoverBlob ? 'webp' : ''),
        hasCoverBlob,
        coverWidth: existing && existing.coverWidth ? existing.coverWidth : 0,
        coverHeight: existing && existing.coverHeight ? existing.coverHeight : 0,
        isCustomCover: existing ? Boolean(existing.isCustomCover) : false,
        coverVersion: existing && existing.coverVersion ? existing.coverVersion : 6,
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
    });
  }

  async function updateComicCover(comicId, coverAsset, isCustom = false) {
    if (!comicId || !coverAsset) return null;
    return withComicLock(comicId, async () => {
      const existing = await getComic(comicId);
      if (!existing) return null;

      const coverBlob = typeof coverAsset === 'object' ? coverAsset.coverBlob || null : null;
      const coverDataUrl = typeof coverAsset === 'string' ? coverAsset : coverAsset.coverDataUrl || '';

      let saveRes = { ok: false, coverFile: existing.coverFile || '' };
      if (coverBlob) {
        saveRes = await saveCoverBlob(comicId, coverBlob, existing.title);
      }

      if (!saveRes.ok && !coverDataUrl) return null;

      existing.hasCoverBlob = saveRes.ok;
      existing.coverDataUrl = saveRes.ok ? '' : coverDataUrl;
      if (saveRes.coverFile) {
        existing.coverFile = saveRes.coverFile;
      }
      existing.coverFormat =
        typeof coverAsset === 'object' && coverAsset.coverFormat
          ? coverAsset.coverFormat
          : coverBlob && (coverBlob.type || '').toLowerCase() === 'image/webp'
            ? 'webp'
            : existing.coverFormat || '';
      existing.coverWidth =
        typeof coverAsset === 'object' && coverAsset.coverWidth ? coverAsset.coverWidth : existing.coverWidth || 0;
      existing.coverHeight =
        typeof coverAsset === 'object' && coverAsset.coverHeight ? coverAsset.coverHeight : existing.coverHeight || 0;
      existing.coverVersion = 6;
      if (isCustom) {
        existing.isCustomCover = true;
      }
      await saveComicRecord(existing);
      return existing;
    });
  }

  async function updateComicProgress(comicId, patch) {
    if (!comicId) return null;
    return withComicLock(comicId, async () => {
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
    });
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
    return withComicLock(comicId, async () => {
      const db = await openDb();
      if (db) {
        try {
          await txPromise(db, [STORE_COMICS, STORE_FILES, STORE_COVERS], 'readwrite', (tx) => {
            tx.objectStore(STORE_COMICS).delete(comicId);
            tx.objectStore(STORE_FILES).delete(comicId);
            tx.objectStore(STORE_COVERS).delete(comicId);
          });
        } catch (_) {}
      }
      const invoke = getTauriInvoke();
      if (invoke) {
        try {
          await invoke('delete_portable_cover', { comicId });
        } catch (_) {}
      }
      const remaining = readLocalFallback().filter((c) => c.id !== comicId);
      writeLocalFallback(remaining);
      await syncPortableLibraryFromStore();
    });
  }

  async function clearAll() {
    const db = await openDb();
    if (db) {
      try {
        await txPromise(db, [STORE_COMICS, STORE_FILES, STORE_COVERS], 'readwrite', (tx) => {
          tx.objectStore(STORE_COMICS).clear();
          tx.objectStore(STORE_FILES).clear();
          tx.objectStore(STORE_COVERS).clear();
        });
      } catch (_) {}
    }
    const invoke = getTauriInvoke();
    if (invoke) {
      try {
        await invoke('clear_portable_covers');
      } catch (_) {}
    }
    writeLocalFallback([]);
    await writePortableLibraryList([]);
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  }

  async function generateCoverAsset(blob) {
    if (!blob) return null;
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

      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      if (!srcW || !srcH) return null;

      let coverBlob = blob;
      let coverFormat = (blob.type || '').toLowerCase() === 'image/webp' ? 'webp' : '';

      // 保持原图分辨率不变，统一转换为高画质 WebP 格式以显著缩小体积
      if (coverFormat !== 'webp') {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = srcW;
          canvas.height = srcH;
          const ctx = canvas.getContext('2d');
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(img, 0, 0, srcW, srcH);

          const webpBlob = await new Promise((resolve) => {
            canvas.toBlob((res) => resolve(res), 'image/webp', 0.95);
          });
          if (webpBlob && webpBlob.size > 0 && webpBlob.type === 'image/webp') {
            coverBlob = webpBlob;
            coverFormat = 'webp';
          }
        } catch (_) {}
      }

      const db = await openDb();
      const coverDataUrl = db ? '' : await blobToDataUrl(coverBlob);
      return {
        coverBlob,
        coverDataUrl,
        coverFormat: coverFormat || 'webp',
        coverWidth: srcW,
        coverHeight: srcH
      };
    } catch (_) {
      return null;
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  }

  async function generateCoverFromBlob(blob) {
    const asset = await generateCoverAsset(blob);
    if (!asset) return '';
    if (asset.coverDataUrl) return asset.coverDataUrl;
    return blobToDataUrl(asset.coverBlob);
  }

  async function exportLibraryJson() {
    const comics = await listComics();
    const payload = buildLibraryExportObject(comics);
    const jsonText = JSON.stringify(payload, null, 2);
    let portablePath = '';
    const invoke = getTauriInvoke();
    if (invoke) {
      try {
        portablePath = await invoke('save_portable_library_json', { jsonText });
      } catch (_) {}
    }
    return {
      jsonText,
      count: comics.length,
      portablePath
    };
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
    getCoverBlob,
    getCoverBlobsMap,
    upsertComicFromSession,
    updateComicCover,
    updateComicProgress,
    loadComicFiles,
    deleteComic,
    clearAll,
    generateCoverAsset,
    generateCoverFromBlob,
    exportLibraryJson,
    formatRelativeTime
  };
})(window);
