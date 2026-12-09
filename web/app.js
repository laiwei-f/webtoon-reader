(function () {
  'use strict';

  const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });
  const STORAGE_PREFS_KEY = 'scrolltoon_prefs_v1';
  const STORAGE_PROGRESS_KEY = 'scrolltoon_progress_v2';
  const THEMES = ['dark', 'slate', 'paper'];
  const THEME_LABELS = { dark: '暗夜黑', slate: '柔雾灰', paper: '暖纸白' };
  const SOURCE_LABELS = {
    demo: '示例',
    folder: '文件夹',
    archive: '压缩包',
    images: '图片集'
  };

  const els = {
    body: document.body,
    html: document.documentElement,
    topHud: document.getElementById('top-hud'),
    bottomHud: document.getElementById('bottom-hud'),
    btnSidebar: document.getElementById('btn-sidebar'),
    btnCloseSidebar: document.getElementById('btn-close-sidebar'),
    sidebar: document.getElementById('sidebar'),
    sidebarBackdrop: document.getElementById('sidebar-backdrop'),
    sidebarChapters: document.getElementById('sidebar-chapters'),
    sidebarPages: document.getElementById('sidebar-pages'),
    sidebarPagesToolbar: document.getElementById('sidebar-pages-toolbar'),
    sidebarPageStatus: document.getElementById('sidebar-page-status'),
    btnLocatePage: document.getElementById('btn-locate-page'),
    sidebarPagesList: document.getElementById('sidebar-pages-list'),
    tabBtns: document.querySelectorAll('.tab-btn'),
    btnHome: document.getElementById('btn-home'),
    btnGallery: document.getElementById('btn-gallery'),
    currentTitle: document.getElementById('current-title'),
    btnPrevChapter: document.getElementById('btn-prev-chapter'),
    btnNextChapter: document.getElementById('btn-next-chapter'),
    chapterSelect: document.getElementById('chapter-select'),
    btnOpenFolder: document.getElementById('btn-open-folder'),
    btnOpenArchive: document.getElementById('btn-open-archive'),
    welcomeFolderBtn: document.getElementById('welcome-folder-btn'),
    welcomeArchiveBtn: document.getElementById('welcome-archive-btn'),
    welcomeDemoBtn: document.getElementById('welcome-demo-btn'),
    resumeBanner: document.getElementById('resume-banner'),
    resumeBannerTitle: document.getElementById('resume-banner-title'),
    resumeBannerMeta: document.getElementById('resume-banner-meta'),
    btnResumeCurrent: document.getElementById('btn-resume-current'),
    galleryCount: document.getElementById('gallery-count'),
    galleryHeightSlider: document.getElementById('gallery-height-slider'),
    galleryHeightValue: document.getElementById('gallery-height-value'),
    btnExportJson: document.getElementById('btn-export-json'),
    btnClearGallery: document.getElementById('btn-clear-gallery'),
    galleryGrid: document.getElementById('gallery-grid'),
    inputFolder: document.getElementById('input-folder'),
    inputFiles: document.getElementById('input-files'),
    inputCoverImage: document.getElementById('input-cover-image'),
    btnTheme: document.getElementById('btn-theme'),
    btnFullscreen: document.getElementById('btn-fullscreen'),
    btnHelp: document.getElementById('btn-help'),
    btnCloseHelp: document.getElementById('btn-close-help'),
    helpModal: document.getElementById('help-modal'),
    coverModal: document.getElementById('cover-modal'),
    coverModalTitle: document.getElementById('cover-modal-title'),
    btnCloseCover: document.getElementById('btn-close-cover'),
    coverChapterSelect: document.getElementById('cover-chapter-select'),
    btnUploadCover: document.getElementById('btn-upload-cover'),
    coverPickerStatus: document.getElementById('cover-picker-status'),
    coverPickerGrid: document.getElementById('cover-picker-grid'),
    readerViewport: document.getElementById('reader-viewport'),
    welcomeScreen: document.getElementById('welcome-screen'),
    stripWrapper: document.getElementById('strip-wrapper'),
    stripContainer: document.getElementById('strip-container'),
    endOfChapter: document.getElementById('end-of-chapter'),
    endChapterLabel: document.getElementById('end-chapter-label'),
    btnEndPrev: document.getElementById('btn-end-prev'),
    btnEndTop: document.getElementById('btn-end-top'),
    btnEndNext: document.getElementById('btn-end-next'),
    dragOverlay: document.getElementById('drag-overlay'),
    pageIndicator: document.getElementById('page-indicator'),
    progressSlider: document.getElementById('progress-slider'),
    percentIndicator: document.getElementById('percent-indicator'),
    btnWidthDec: document.getElementById('btn-width-dec'),
    btnWidthInc: document.getElementById('btn-width-inc'),
    widthSlider: document.getElementById('width-slider'),
    widthValue: document.getElementById('width-value'),
    btnWidthFit: document.getElementById('btn-width-fit'),
    btnAutoscroll: document.getElementById('btn-autoscroll'),
    autoscrollSpeed: document.getElementById('autoscroll-speed'),
    btnHideHud: document.getElementById('btn-hide-hud'),
    toast: document.getElementById('toast')
  };

  const state = {
    currentComicId: '',
    currentComicTitle: '',
    chapters: [],
    currentChapterIndex: -1,
    activePageIndex: 0,
    activePageOffsetRatio: 0,
    activeScrollRatio: 0,
    savedReaderScrollTop: 0,
    isRestoringChapter: false,
    activeBlobUrls: [],
    loadGeneration: 0,
    observer: null,
    slotElements: [],
    loadedSlots: new Set(),
    loadingSlots: new Set(),
    jumpCleanup: null,
    progressPersistTimer: null,
    width: 780,
    fitFull: false,
    galleryCardHeight: 280,
    theme: 'dark',
    autoScroll: false,
    autoScrollSpeed: 2,
    autoScrollRaf: null,
    autoScrollLastTime: 0,
    toastTimer: null,
    scrollRafPending: false,
    dragDepth: 0,
    coverPickerComicId: '',
    coverPickerChapters: [],
    coverPickerBlobUrls: [],
    coverPickerSessionGen: 0,
    galleryCoverUrls: [],
    galleryRenderGen: 0
  };

  /* ===== 工具函数 ===== */
  function naturalCompare(a, b) {
    return collator.compare(a, b);
  }

  function showToast(msg, duration = 2400) {
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      els.toast.classList.add('hidden');
    }, duration);
  }

  function isArchiveName(name) {
    const lower = (name || '').toLowerCase();
    return lower.endsWith('.zip') || lower.endsWith('.cbz');
  }

  function isUnsupportedArchiveName(name) {
    const lower = (name || '').toLowerCase();
    return lower.endsWith('.rar') || lower.endsWith('.cbr') || lower.endsWith('.7z');
  }

  function stripExtension(name) {
    const idx = name.lastIndexOf('.');
    return idx > 0 ? name.slice(0, idx) : name;
  }

  function isReaderVisible() {
    return !els.stripWrapper.classList.contains('hidden') && state.currentChapterIndex >= 0;
  }

  function getHudTopOffset() {
    if (els.body.classList.contains('hud-hidden')) return 0;
    return els.topHud ? els.topHud.offsetHeight || 56 : 56;
  }

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_PREFS_KEY);
      if (!raw) return;
      const prefs = JSON.parse(raw);
      if (typeof prefs.width === 'number' && prefs.width >= 360 && prefs.width <= 1600) {
        state.width = prefs.width;
      }
      if (typeof prefs.fitFull === 'boolean') {
        state.fitFull = prefs.fitFull;
      }
      if (THEMES.includes(prefs.theme)) {
        state.theme = prefs.theme;
      }
      if (typeof prefs.autoScrollSpeed === 'number') {
        state.autoScrollSpeed = prefs.autoScrollSpeed;
      }
      if (typeof prefs.galleryCardHeight === 'number' && prefs.galleryCardHeight >= 180 && prefs.galleryCardHeight <= 480) {
        state.galleryCardHeight = prefs.galleryCardHeight;
      }
    } catch (_) {}
  }

  function savePrefs() {
    try {
      localStorage.setItem(
        STORAGE_PREFS_KEY,
        JSON.stringify({
          width: state.width,
          fitFull: state.fitFull,
          galleryCardHeight: state.galleryCardHeight,
          theme: state.theme,
          autoScrollSpeed: state.autoScrollSpeed
        })
      );
    } catch (_) {}
  }

  function getChapterKey(chapter) {
    return (chapter && (chapter.id || chapter.title)) || '';
  }

  function getScopedStorageKey(comicId, chapter) {
    return `${comicId || 'default'}::${getChapterKey(chapter)}`;
  }

  function saveLocalChapterProgress(comicId, chapter, ratio, pageIndex, pageOffsetRatio) {
    if (!chapter) return;
    try {
      const raw = localStorage.getItem(STORAGE_PROGRESS_KEY);
      const map = raw ? JSON.parse(raw) : {};
      const key = getScopedStorageKey(comicId, chapter);
      map[key] = {
        ratio: Math.max(0, Math.min(1, ratio)),
        pageIndex: Math.max(0, pageIndex || 0),
        pageOffsetRatio: Math.max(0, Math.min(1, pageOffsetRatio || 0))
      };
      const keys = Object.keys(map);
      if (keys.length > 200) {
        delete map[keys[0]];
      }
      localStorage.setItem(STORAGE_PROGRESS_KEY, JSON.stringify(map));
    } catch (_) {}
  }

  async function getSavedChapterProgress(comicId, chapter) {
    if (!chapter) return null;
    const chapterKey = getChapterKey(chapter);
    if (window.ScrollToonGallery && comicId) {
      try {
        const comic = await window.ScrollToonGallery.getComic(comicId);
        if (comic && comic.chapterProgress && comic.chapterProgress[chapterKey]) {
          return comic.chapterProgress[chapterKey];
        }
      } catch (_) {}
    }
    try {
      const raw = localStorage.getItem(STORAGE_PROGRESS_KEY);
      if (!raw) return null;
      const map = JSON.parse(raw);
      return map[getScopedStorageKey(comicId, chapter)] || null;
    } catch (_) {
      return null;
    }
  }

  function buildCurrentProgressPatch() {
    const chapter = state.chapters[state.currentChapterIndex];
    if (!chapter) return null;
    return {
      chapterIndex: state.currentChapterIndex,
      chapterTitle: chapter.title,
      chapterKey: getChapterKey(chapter),
      pageIndex: state.activePageIndex,
      pageTotal: chapter.pages.length,
      pageOffsetRatio: state.activePageOffsetRatio,
      scrollRatio: state.activeScrollRatio
    };
  }

  function scheduleGalleryProgressSync(immediate = false) {
    const comicId = state.currentComicId;
    const patch = buildCurrentProgressPatch();
    if (!comicId || !patch || !window.ScrollToonGallery) {
      return Promise.resolve(null);
    }

    if (immediate) {
      clearTimeout(state.progressPersistTimer);
      state.progressPersistTimer = null;
      return window.ScrollToonGallery.updateComicProgress(comicId, patch).catch(() => null);
    }

    if (state.progressPersistTimer) return Promise.resolve(null);
    state.progressPersistTimer = setTimeout(() => {
      state.progressPersistTimer = null;
      const latestComicId = state.currentComicId;
      const latestPatch = buildCurrentProgressPatch();
      if (latestComicId && latestPatch && window.ScrollToonGallery) {
        window.ScrollToonGallery.updateComicProgress(latestComicId, latestPatch).catch(() => {});
      }
    }, 260);
    return Promise.resolve(null);
  }

  function applyGalleryCardHeight(height) {
    const clamped = Math.max(180, Math.min(480, Math.round(height / 10) * 10));
    state.galleryCardHeight = clamped;
    if (els.galleryGrid) {
      els.galleryGrid.style.setProperty('--gallery-card-height', `${clamped}px`);
    }
    if (els.galleryHeightSlider) {
      els.galleryHeightSlider.value = String(clamped);
    }
    if (els.galleryHeightValue) {
      els.galleryHeightValue.textContent = `${clamped}px`;
    }
    savePrefs();
  }

  /* ===== 外观与宽度控制 ===== */
  function applyTheme(theme, announce = false) {
    state.theme = theme;
    els.html.setAttribute('data-theme', theme);
    savePrefs();
    if (announce) {
      showToast(`阅读背景：${THEME_LABELS[theme]}`);
    }
  }

  function cycleTheme() {
    const idx = THEMES.indexOf(state.theme);
    const next = THEMES[(idx + 1) % THEMES.length];
    applyTheme(next, true);
  }

  function applyWidth(newWidth, fitFull = false) {
    const clamped = Math.max(360, Math.min(1600, Math.round(newWidth / 10) * 10));

    const vp = els.readerViewport;
    const prevMax = Math.max(1, vp.scrollHeight - vp.clientHeight);
    const prevRatio = vp.scrollTop / prevMax;

    state.width = clamped;
    state.fitFull = fitFull;

    els.widthSlider.value = String(clamped);
    if (fitFull) {
      els.stripContainer.classList.add('fit-full');
      els.widthValue.textContent = '100%';
      els.btnWidthFit.classList.add('active');
    } else {
      els.stripContainer.classList.remove('fit-full');
      els.stripContainer.style.width = `${clamped}px`;
      els.widthValue.textContent = `${clamped}px`;
      els.btnWidthFit.classList.remove('active');
    }

    if (isReaderVisible() && prevRatio > 0.01) {
      requestAnimationFrame(() => {
        const nextMax = Math.max(1, vp.scrollHeight - vp.clientHeight);
        vp.scrollTop = prevRatio * nextMax;
      });
    }

    savePrefs();
  }

  /* ===== 侧边栏与弹窗 ===== */
  function scrollSidebarActivePageIntoView(instant = false) {
    const activeItem = els.sidebarPagesList.querySelector('.list-item.active');
    if (!activeItem) return;
    activeItem.scrollIntoView({
      block: 'center',
      behavior: instant ? 'auto' : 'smooth'
    });
  }

  function toggleSidebar(force) {
    const open = typeof force === 'boolean' ? force : !els.sidebar.classList.contains('open');
    els.sidebar.classList.toggle('open', open);
    els.sidebarBackdrop.classList.toggle('open', open);
    els.sidebar.setAttribute('aria-hidden', open ? 'false' : 'true');
    if (open && els.sidebarPages.classList.contains('active')) {
      requestAnimationFrame(() => scrollSidebarActivePageIntoView(true));
    }
  }

  function switchSidebarTab(tabName) {
    els.tabBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    els.sidebarChapters.classList.toggle('active', tabName === 'chapters');
    els.sidebarPages.classList.toggle('active', tabName === 'pages');
    if (tabName === 'pages') {
      requestAnimationFrame(() => scrollSidebarActivePageIntoView(true));
    }
  }

  function toggleHelpModal(force) {
    const show = typeof force === 'boolean' ? force : els.helpModal.classList.contains('hidden');
    els.helpModal.classList.toggle('hidden', !show);
  }

  function toggleHud(forceHidden) {
    const hide = typeof forceHidden === 'boolean' ? forceHidden : !els.body.classList.contains('hud-hidden');
    els.body.classList.toggle('hud-hidden', hide);
  }

  /* ===== 自动滚动 ===== */
  function setAutoScroll(enabled) {
    state.autoScroll = enabled;
    els.btnAutoscroll.classList.toggle('active', enabled);
    if (state.autoScrollRaf) {
      cancelAnimationFrame(state.autoScrollRaf);
      state.autoScrollRaf = null;
    }
    if (!enabled) return;

    state.autoScrollLastTime = performance.now();
    const tick = (now) => {
      if (!state.autoScroll) return;
      const dt = Math.min(64, now - state.autoScrollLastTime);
      state.autoScrollLastTime = now;

      const vp = els.readerViewport;
      const pxPerSec = state.autoScrollSpeed * 65;
      vp.scrollTop += (pxPerSec * dt) / 1000;

      if (vp.scrollTop + vp.clientHeight >= vp.scrollHeight - 2) {
        setAutoScroll(false);
        showToast('已滚动至本话末尾');
        return;
      }
      state.autoScrollRaf = requestAnimationFrame(tick);
    };
    state.autoScrollRaf = requestAnimationFrame(tick);
  }

  /* ===== 精确定位与跳转核心 ===== */
  function cancelJumpStabilizer() {
    if (state.jumpCleanup) {
      state.jumpCleanup();
      state.jumpCleanup = null;
    }
  }

  function alignViewportToSlot(slot, pageOffsetRatio = 0) {
    if (!slot || !slot.isConnected) return;
    const vp = els.readerViewport;
    const vpRect = vp.getBoundingClientRect();
    const slotRect = slot.getBoundingClientRect();
    const hudOffset = getHudTopOffset();
    const extraOffset = pageOffsetRatio > 0 ? slotRect.height * Math.min(0.92, pageOffsetRatio) : 0;
    const desiredScrollTop = vp.scrollTop + (slotRect.top - vpRect.top) - hudOffset + extraOffset;
    vp.scrollTop = Math.max(0, desiredScrollTop);
  }

  function pinSlotDuringLazyLoads(slot, gen, pageOffsetRatio = 0, durationMs = 1500) {
    cancelJumpStabilizer();
    alignViewportToSlot(slot, pageOffsetRatio);

    let resizeObserver = null;
    let timer = null;
    const stop = () => {
      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      els.readerViewport.removeEventListener('wheel', stop);
      els.readerViewport.removeEventListener('touchstart', stop);
      els.readerViewport.removeEventListener('pointerdown', stop);
      window.removeEventListener('keydown', onKeyInterrupt);
    };

    const onKeyInterrupt = (e) => {
      if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', ' '].includes(e.key)) {
        stop();
      }
    };

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        if (gen !== state.loadGeneration || !isReaderVisible()) {
          stop();
          return;
        }
        alignViewportToSlot(slot, pageOffsetRatio);
      });
      resizeObserver.observe(els.stripContainer);
    }

    els.readerViewport.addEventListener('wheel', stop, { passive: true });
    els.readerViewport.addEventListener('touchstart', stop, { passive: true });
    els.readerViewport.addEventListener('pointerdown', stop, { passive: true });
    window.addEventListener('keydown', onKeyInterrupt);
    timer = setTimeout(stop, durationMs);

    state.jumpCleanup = stop;
  }

  function setActivePageIndicator(activeIdx, totalPages) {
    state.activePageIndex = activeIdx;
    els.pageIndicator.textContent = `${activeIdx + 1} / ${totalPages}`;
    els.sidebarPageStatus.textContent = `当前：第 ${activeIdx + 1} / ${totalPages} 张`;

    const pageItems = els.sidebarPagesList.querySelectorAll('.list-item');
    pageItems.forEach((item, i) => {
      item.classList.toggle('active', i === activeIdx);
    });
  }

  async function jumpToPage(targetIdx, options = {}) {
    const { closeSidebarOnMobile = false, pageOffsetRatio = 0, scrollSidebar = true } = options;
    const chapter = state.chapters[state.currentChapterIndex];
    if (!chapter || targetIdx < 0 || targetIdx >= chapter.pages.length) return;

    const slot = state.slotElements[targetIdx];
    if (!slot) return;

    setAutoScroll(false);
    const gen = state.loadGeneration;

    setActivePageIndicator(targetIdx, chapter.pages.length);
    if (scrollSidebar && els.sidebar.classList.contains('open')) {
      scrollSidebarActivePageIntoView();
    }

    // 先按当前高度立刻对齐并开启锚点锁定
    pinSlotDuringLazyLoads(slot, gen, pageOffsetRatio, 1800);

    // 预加载目标图片及其前后相邻页，保证真实尺寸到位
    const preloadTargets = [targetIdx, targetIdx - 1, targetIdx + 1, targetIdx + 2].filter(
      (i) => i >= 0 && i < chapter.pages.length
    );
    await Promise.all(preloadTargets.map((i) => loadSlot(i, gen)));

    if (gen !== state.loadGeneration || !isReaderVisible()) return;
    alignViewportToSlot(slot, pageOffsetRatio);
    updateScrollMetrics();

    if (closeSidebarOnMobile && window.innerWidth <= 820) {
      toggleSidebar(false);
    }
  }

  /* ===== 资源清理与画廊视图 ===== */
  function cleanupActiveChapter() {
    cancelJumpStabilizer();
    state.loadGeneration += 1;
    if (state.observer) {
      state.observer.disconnect();
      state.observer = null;
    }
    state.activeBlobUrls.forEach((url) => URL.revokeObjectURL(url));
    state.activeBlobUrls = [];
    state.slotElements = [];
    state.loadedSlots.clear();
    state.loadingSlots.clear();
    els.stripContainer.innerHTML = '';
    setAutoScroll(false);
  }

  function updateResumeBanner() {
    if (state.chapters.length > 0 && state.currentChapterIndex >= 0) {
      const ch = state.chapters[state.currentChapterIndex];
      const pct = Math.round((state.activeScrollRatio || 0) * 100);
      els.resumeBannerTitle.textContent = state.currentComicTitle || ch.title;
      els.resumeBannerMeta.textContent = `${ch.title} · 第 ${state.activePageIndex + 1}/${ch.pages.length} 张 (${pct}%)`;
      els.resumeBanner.classList.remove('hidden');
    } else {
      els.resumeBanner.classList.add('hidden');
    }
  }

  function revokeGalleryCoverUrls() {
    state.galleryCoverUrls.forEach((url) => URL.revokeObjectURL(url));
    state.galleryCoverUrls = [];
  }

  function applyCoverSizing(cardEl, coverEl, imgEl, nw, nh) {
    if (!nw || !nh) return;
    if (nh > nw * 1.6) {
      cardEl.style.aspectRatio = `${nw} / ${Math.round(nw * 1.6)}`;
      coverEl.style.width = '100%';
      imgEl.style.width = '100%';
    } else {
      cardEl.style.aspectRatio = '';
      coverEl.style.width = '';
      imgEl.style.width = '';
    }
  }

  function createGalleryCoverImg(cardEl, coverEl, comic, src) {
    const img = document.createElement('img');
    img.src = src;
    img.alt = comic.title;
    if (comic.coverWidth && comic.coverHeight) {
      applyCoverSizing(cardEl, coverEl, img, comic.coverWidth, comic.coverHeight);
    } else {
      img.addEventListener(
        'load',
        () => applyCoverSizing(cardEl, coverEl, img, img.naturalWidth, img.naturalHeight),
        { once: true }
      );
    }
    return img;
  }

  async function upgradeLegacyCovers(tasks, renderGen) {
    if (!window.ScrollToonGallery || !tasks.length) return;
    for (const task of tasks) {
      if (renderGen !== state.galleryRenderGen) return;
      const { comic, cardEl, coverEl, existingBlob } = task;
      try {
        let sourceBlob = existingBlob || null;
        if (!sourceBlob) {
          if (comic.sourceType === 'demo' && window.ScrollToonDemo) {
            const chapters = await window.ScrollToonDemo.createDemoChapters();
            if (chapters[0] && chapters[0].pages[0]) {
              sourceBlob = await chapters[0].pages[0].loadBlob();
            }
          } else if (comic.hasCachedFiles) {
            const cachedFiles = await window.ScrollToonGallery.loadComicFiles(comic.id);
            if (cachedFiles && cachedFiles.length > 0) {
              const parsed = await parseChaptersFromFiles(cachedFiles);
              if (parsed.chapters[0] && parsed.chapters[0].pages[0]) {
                sourceBlob = await parsed.chapters[0].pages[0].loadBlob();
              }
            }
          }
        }
        if (!sourceBlob || renderGen !== state.galleryRenderGen) continue;

        const coverAsset = await window.ScrollToonGallery.generateCoverAsset(sourceBlob);
        if (!coverAsset || renderGen !== state.galleryRenderGen) continue;

        await window.ScrollToonGallery.updateComicCover(comic.id, coverAsset, Boolean(comic.isCustomCover));
        if (renderGen !== state.galleryRenderGen || !coverEl.isConnected) continue;

        const freshUrl = URL.createObjectURL(coverAsset.coverBlob);
        state.galleryCoverUrls.push(freshUrl);
        const existingImg = coverEl.querySelector('img');
        const nextComicMeta = {
          ...comic,
          coverWidth: coverAsset.coverWidth,
          coverHeight: coverAsset.coverHeight
        };
        if (existingImg) {
          applyCoverSizing(cardEl, coverEl, existingImg, coverAsset.coverWidth, coverAsset.coverHeight);
          existingImg.src = freshUrl;
        } else {
          const fallback = coverEl.querySelector('.gallery-cover-fallback');
          if (fallback) fallback.remove();
          coverEl.insertBefore(createGalleryCoverImg(cardEl, coverEl, nextComicMeta, freshUrl), coverEl.firstChild);
        }
      } catch (_) {}
    }
  }

  async function renderGallery() {
    if (!window.ScrollToonGallery) return;
    const renderGen = ++state.galleryRenderGen;
    const comics = await window.ScrollToonGallery.listComics();
    if (renderGen !== state.galleryRenderGen) return;
    const coverBlobsMap = window.ScrollToonGallery.getCoverBlobsMap
      ? await window.ScrollToonGallery.getCoverBlobsMap(comics)
      : new Map();
    if (renderGen !== state.galleryRenderGen) return;

    revokeGalleryCoverUrls();
    els.galleryCount.textContent = `${comics.length} 部作品`;
    if (els.btnExportJson) {
      els.btnExportJson.classList.toggle('hidden', comics.length === 0);
    }
    els.btnClearGallery.classList.toggle('hidden', comics.length === 0);

    if (comics.length === 0) {
      els.galleryGrid.innerHTML =
        '<div class="gallery-empty"><span>暂无添加过的条漫记录。打开文件夹、拖入压缩包或体验示例条漫后，会自动收录到这里并保留各自的阅读进度。</span></div>';
      return;
    }

    const pendingUpgrades = [];
    els.galleryGrid.innerHTML = '';
    comics.forEach((comic) => {
      const card = document.createElement('div');
      card.className = `gallery-card${comic.id === state.currentComicId ? ' is-active' : ''}`;
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', `打开 ${comic.title}`);

      const pct = Math.round((comic.lastScrollRatio || 0) * 100);
      const sourceLabel = SOURCE_LABELS[comic.sourceType] || '本地';
      const pageNum = (comic.lastPageIndex || 0) + 1;
      const pageTotal = comic.lastPageTotal || comic.totalPages || 0;
      const progressText =
        comic.lastChapterTitle
          ? `${comic.lastChapterTitle} · ${pageNum}/${pageTotal} (${pct}%)`
          : `共 ${comic.chapterCount} 话 · ${comic.totalPages} 张`;
      const timeLabel = window.ScrollToonGallery.formatRelativeTime(comic.lastReadAt || comic.addedAt);
      const cacheLabel = comic.hasCachedFiles ? `${comic.chapterCount} 话` : '需重选文件';

      const cover = document.createElement('div');
      cover.className = 'gallery-cover';

      const coverBlob = coverBlobsMap.get(comic.id);
      let coverSrc = '';
      if (coverBlob) {
        coverSrc = URL.createObjectURL(coverBlob);
        state.galleryCoverUrls.push(coverSrc);
      } else if (comic.coverDataUrl) {
        coverSrc = comic.coverDataUrl;
      }

      if (coverSrc) {
        cover.appendChild(createGalleryCoverImg(card, cover, comic, coverSrc));
      } else {
        const fallback = document.createElement('div');
        fallback.className = 'gallery-cover-fallback';
        fallback.textContent = comic.title;
        cover.appendChild(fallback);
      }

      const isDesktop = Boolean(window.__TAURI__ && window.__TAURI__.core);
      const isWebp = Boolean(coverBlob && (coverBlob.type || '').toLowerCase() === 'image/webp');
      const needsDesktopCoverFile = isDesktop && !comic.coverFile;
      if (
        (comic.isCustomCover && coverBlob && (!isWebp || (comic.coverVersion || 0) < 6 || needsDesktopCoverFile)) ||
        (!comic.isCustomCover && (!coverBlob || !isWebp || (comic.coverVersion || 0) < 6 || needsDesktopCoverFile))
      ) {
        pendingUpgrades.push({
          comic,
          cardEl: card,
          coverEl: cover,
          existingBlob:
            comic.isCustomCover || (comic.coverVersion || 0) >= 5 || !comic.hasCachedFiles
              ? coverBlob || null
              : null
        });
      }

      const sourceBadge = document.createElement('span');
      sourceBadge.className = 'gallery-source-badge';
      sourceBadge.textContent = sourceLabel;
      cover.appendChild(sourceBadge);

      const actions = document.createElement('div');
      actions.className = 'gallery-card-actions';

      const coverBtn = document.createElement('button');
      coverBtn.className = 'gallery-cover-btn';
      coverBtn.title = '自定义封面图片';
      coverBtn.setAttribute('aria-label', `为 ${comic.title} 自定义封面`);
      coverBtn.innerHTML =
        '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>';
      coverBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openCoverPickerModal(comic);
      });

      const delBtn = document.createElement('button');
      delBtn.className = 'gallery-delete-btn';
      delBtn.title = '从画廊移除';
      delBtn.setAttribute('aria-label', `移除 ${comic.title}`);
      delBtn.innerHTML =
        '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
      delBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await window.ScrollToonGallery.deleteComic(comic.id);
        if (state.currentComicId === comic.id) {
          state.currentComicId = '';
        }
        renderGallery();
        showToast(`已从画廊移除「${comic.title}」`);
      });

      actions.appendChild(coverBtn);
      actions.appendChild(delBtn);
      cover.appendChild(actions);

      const track = document.createElement('div');
      track.className = 'gallery-progress-track';
      const fill = document.createElement('div');
      fill.className = 'gallery-progress-fill';
      fill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
      track.appendChild(fill);
      cover.appendChild(track);

      const body = document.createElement('div');
      body.className = 'gallery-card-body';

      const titleEl = document.createElement('div');
      titleEl.className = 'gallery-card-title';
      titleEl.textContent = comic.title;
      titleEl.title = comic.title;

      const progEl = document.createElement('div');
      progEl.className = 'gallery-card-progress';
      progEl.textContent = progressText;
      progEl.title = progressText;

      const metaEl = document.createElement('div');
      metaEl.className = 'gallery-card-meta';
      metaEl.innerHTML = `<span></span><span></span>`;
      metaEl.children[0].textContent = cacheLabel;
      metaEl.children[1].textContent = timeLabel;

      body.appendChild(titleEl);
      body.appendChild(progEl);
      body.appendChild(metaEl);

      card.appendChild(cover);
      card.appendChild(body);

      const openCard = () => openComicFromGallery(comic);
      card.addEventListener('click', openCard);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openCard();
        }
      });

      els.galleryGrid.appendChild(card);
    });

    if (pendingUpgrades.length > 0) {
      upgradeLegacyCovers(pendingUpgrades, renderGen);
    }
  }

  async function openComicFromGallery(comic) {
    if (!comic) return;

    // 如果是当前内存里已经打开的作品，直接恢复阅读视图
    if (comic.id === state.currentComicId && state.chapters.length > 0 && state.currentChapterIndex >= 0) {
      resumeCurrentReading();
      return;
    }

    if (comic.sourceType === 'demo') {
      await loadDemo(true);
      return;
    }

    if (window.ScrollToonGallery) {
      const cachedFiles = await window.ScrollToonGallery.loadComicFiles(comic.id);
      if (cachedFiles && cachedFiles.length > 0) {
        showToast(`正在从画廊恢复「${comic.title}」...`, 1600);
        await buildChaptersFromFiles(cachedFiles, {
          comicIdOverride: comic.id,
          comicTitleOverride: comic.title,
          sourceTypeOverride: comic.sourceType,
          skipFileCacheWrite: true,
          restoreSaved: true
        });
        return;
      }
    }

    showToast(`「${comic.title}」文件未缓存（可能体积较大），请重新选择或拖入原文件以接续阅读进度`, 3600);
    if (comic.sourceType === 'folder') {
      els.inputFolder.value = '';
      els.inputFolder.click();
    } else {
      els.inputFiles.value = '';
      els.inputFiles.click();
    }
  }

  function resumeCurrentReading() {
    if (state.chapters.length === 0 || state.currentChapterIndex < 0) return;
    state.isRestoringChapter = true;
    els.welcomeScreen.classList.add('hidden');
    els.stripWrapper.classList.remove('hidden');

    const targetSlot = state.slotElements[state.activePageIndex];
    if (state.savedReaderScrollTop > 0) {
      els.readerViewport.scrollTop = state.savedReaderScrollTop;
    } else if (targetSlot && (state.activePageIndex > 0 || state.activePageOffsetRatio > 0)) {
      alignViewportToSlot(targetSlot, state.activePageOffsetRatio);
    }

    requestAnimationFrame(() => {
      state.isRestoringChapter = false;
      updateScrollMetrics();
    });
  }

  async function showWelcome(keepActiveSession = true) {
    if (isReaderVisible()) {
      updateScrollMetrics();
      state.savedReaderScrollTop = els.readerViewport.scrollTop;
      await scheduleGalleryProgressSync(true);
    }

    setAutoScroll(false);
    toggleSidebar(false);
    toggleHud(false);

    if (!keepActiveSession) {
      cleanupActiveChapter();
      state.currentComicId = '';
      state.currentComicTitle = '';
      state.chapters = [];
      state.currentChapterIndex = -1;
      state.activePageIndex = 0;
      state.activePageOffsetRatio = 0;
      state.activeScrollRatio = 0;
      state.savedReaderScrollTop = 0;
      els.currentTitle.textContent = '未加载漫画';
      els.chapterSelect.innerHTML = '<option value="">暂无章节</option>';
      els.chapterSelect.disabled = true;
      els.btnPrevChapter.disabled = true;
      els.btnNextChapter.disabled = true;
      els.pageIndicator.textContent = '0 / 0';
      els.percentIndicator.textContent = '0%';
      els.progressSlider.value = '0';
      renderSidebarLists();
    }

    els.welcomeScreen.classList.remove('hidden');
    els.stripWrapper.classList.add('hidden');
    els.readerViewport.scrollTop = 0;
    updateResumeBanner();
    await renderGallery();
  }

  function renderSidebarLists() {
    // 章节列表
    if (state.chapters.length === 0) {
      els.sidebarChapters.innerHTML = '<div class="empty-hint">打开包含多话的文件夹或多个压缩包后，将在此显示章节列表。</div>';
    } else {
      els.sidebarChapters.innerHTML = '';
      state.chapters.forEach((ch, idx) => {
        const btn = document.createElement('button');
        btn.className = `list-item${idx === state.currentChapterIndex ? ' active' : ''}`;
        btn.innerHTML = `<span class="list-item-main"><span class="list-item-name"></span></span><span class="list-item-meta">${ch.pages.length} 张</span>`;
        btn.querySelector('.list-item-name').textContent = ch.title;
        btn.addEventListener('click', () => {
          openChapter(idx, true);
          if (window.innerWidth <= 820) toggleSidebar(false);
        });
        els.sidebarChapters.appendChild(btn);
      });
    }

    // 当前话图片列表
    const current = state.chapters[state.currentChapterIndex];
    if (!current) {
      els.sidebarPagesToolbar.classList.add('hidden');
      els.sidebarPagesList.innerHTML = '<div class="empty-hint">暂无加载的图片。</div>';
    } else {
      els.sidebarPagesToolbar.classList.remove('hidden');
      els.sidebarPageStatus.textContent = `当前：第 ${state.activePageIndex + 1} / ${current.pages.length} 张`;
      els.sidebarPagesList.innerHTML = '';
      current.pages.forEach((p, idx) => {
        const btn = document.createElement('button');
        btn.className = `list-item${idx === state.activePageIndex ? ' active' : ''}${state.loadedSlots.has(idx) ? ' is-loaded' : ''}`;
        btn.dataset.pageIndex = String(idx);
        btn.innerHTML =
          `<span class="list-item-main"><span class="page-dot"></span><span class="list-item-name"></span></span>` +
          `<span class="list-item-right"><button type="button" class="list-item-cover-btn" title="设为作品封面">设为封面</button><span class="list-item-tag">当前</span><span class="list-item-meta">#${idx + 1}</span></span>`;
        btn.querySelector('.list-item-name').textContent = p.name.split('/').pop();
        btn.querySelector('.list-item-cover-btn').addEventListener('click', (e) => {
          e.stopPropagation();
          setPageBlobAsCover(state.currentComicId, p);
        });
        btn.addEventListener('click', () => {
          jumpToPage(idx, { closeSidebarOnMobile: true, scrollSidebar: true });
        });
        els.sidebarPagesList.appendChild(btn);
      });
    }
  }

  function updateChapterControls() {
    const count = state.chapters.length;
    const idx = state.currentChapterIndex;
    els.chapterSelect.innerHTML = '';

    if (count === 0) {
      els.chapterSelect.innerHTML = '<option value="">暂无章节</option>';
      els.chapterSelect.disabled = true;
      els.btnPrevChapter.disabled = true;
      els.btnNextChapter.disabled = true;
      return;
    }

    state.chapters.forEach((ch, i) => {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = `${ch.title} (${ch.pages.length}P)`;
      els.chapterSelect.appendChild(opt);
    });
    els.chapterSelect.value = String(idx);
    els.chapterSelect.disabled = count <= 1;
    els.btnPrevChapter.disabled = idx <= 0;
    els.btnNextChapter.disabled = idx >= count - 1;

    els.btnEndPrev.classList.toggle('hidden', idx <= 0);
    els.btnEndNext.classList.toggle('hidden', idx >= count - 1);
  }

  async function loadSlot(index, generation) {
    if (generation !== state.loadGeneration) return;
    if (state.loadedSlots.has(index) || state.loadingSlots.has(index)) return;

    const chapter = state.chapters[state.currentChapterIndex];
    if (!chapter || !chapter.pages[index]) return;

    const slot = state.slotElements[index];
    if (!slot) return;

    state.loadingSlots.add(index);
    try {
      const blob = await chapter.pages[index].loadBlob();
      if (generation !== state.loadGeneration) return;

      const url = URL.createObjectURL(blob);
      state.activeBlobUrls.push(url);

      const img = document.createElement('img');
      img.className = 'strip-image';
      img.alt = chapter.pages[index].name;
      img.draggable = false;
      img.decoding = 'async';
      img.src = url;

      await new Promise((resolve) => {
        img.onload = () => resolve();
        img.onerror = () => resolve();
      });

      if (typeof img.decode === 'function') {
        try {
          await img.decode();
        } catch (_) {}
      }

      if (generation !== state.loadGeneration) return;

      slot.textContent = '';
      slot.classList.remove('is-loading');
      slot.appendChild(img);
      state.loadedSlots.add(index);

      const pageItem = els.sidebarPagesList.querySelector(`.list-item[data-page-index="${index}"]`);
      if (pageItem) {
        pageItem.classList.add('is-loaded');
      }
    } catch (_) {
      if (generation === state.loadGeneration) {
        slot.textContent = `加载失败: ${chapter.pages[index].name}`;
      }
    } finally {
      state.loadingSlots.delete(index);
    }
  }

  async function openChapter(index, restoreSaved = true) {
    if (index < 0 || index >= state.chapters.length) return;

    if (isReaderVisible()) {
      updateScrollMetrics();
      await scheduleGalleryProgressSync(true);
    }

    cleanupActiveChapter();
    state.isRestoringChapter = true;
    state.currentChapterIndex = index;
    state.activePageIndex = 0;
    state.activePageOffsetRatio = 0;
    state.activeScrollRatio = 0;
    state.savedReaderScrollTop = 0;
    const chapter = state.chapters[index];
    const gen = state.loadGeneration;

    els.welcomeScreen.classList.add('hidden');
    els.stripWrapper.classList.remove('hidden');
    els.endOfChapter.classList.remove('hidden');
    els.currentTitle.textContent = state.currentComicTitle
      ? `${state.currentComicTitle} · ${chapter.title}`
      : chapter.title;
    els.endChapterLabel.textContent = `${chapter.title} · 共 ${chapter.pages.length} 张已读完`;

    applyWidth(state.width, state.fitFull);
    updateChapterControls();
    renderSidebarLists();

    const frag = document.createDocumentFragment();
    state.slotElements = chapter.pages.map((page, i) => {
      const slot = document.createElement('div');
      slot.className = 'strip-slot is-loading';
      slot.dataset.index = String(i);
      slot.textContent = `正在加载第 ${i + 1} / ${chapter.pages.length} 张...`;
      frag.appendChild(slot);
      return slot;
    });
    els.stripContainer.appendChild(frag);

    state.observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const idx = Number(entry.target.dataset.index);
            loadSlot(idx, gen);
            loadSlot(idx + 1, gen);
            loadSlot(idx + 2, gen);
          }
        });
      },
      {
        root: els.readerViewport,
        rootMargin: '1400px 0px'
      }
    );

    state.slotElements.forEach((slot) => state.observer.observe(slot));

    const saved = restoreSaved ? await getSavedChapterProgress(state.currentComicId, chapter) : null;
    if (gen !== state.loadGeneration) {
      state.isRestoringChapter = false;
      return;
    }

    const targetPage =
      saved && typeof saved.pageIndex === 'number' && saved.pageIndex >= 0 && saved.pageIndex < chapter.pages.length
        ? saved.pageIndex
        : 0;
    const targetOffsetRatio = saved && typeof saved.pageOffsetRatio === 'number' ? saved.pageOffsetRatio : 0;

    const initialBatch = new Set([0, 1, 2, 3]);
    if (targetPage > 0) {
      [targetPage - 1, targetPage, targetPage + 1, targetPage + 2].forEach((i) => {
        if (i >= 0 && i < chapter.pages.length) initialBatch.add(i);
      });
    }

    await Promise.all(Array.from(initialBatch).map((i) => loadSlot(i, gen)));
    if (gen !== state.loadGeneration) {
      state.isRestoringChapter = false;
      return;
    }

    if (saved && (targetPage > 0 || targetOffsetRatio > 0.01 || (saved.ratio && saved.ratio > 0.01))) {
      if (state.slotElements[targetPage] && (targetPage > 0 || targetOffsetRatio > 0.01)) {
        pinSlotDuringLazyLoads(state.slotElements[targetPage], gen, targetOffsetRatio, 1800);
      } else {
        const max = Math.max(1, els.readerViewport.scrollHeight - els.readerViewport.clientHeight);
        els.readerViewport.scrollTop = saved.ratio * max;
      }
    } else {
      els.readerViewport.scrollTop = 0;
    }

    state.isRestoringChapter = false;
    updateScrollMetrics();
    await scheduleGalleryProgressSync(true);
  }

  function updateScrollMetrics() {
    if (!isReaderVisible() || state.isRestoringChapter) return;
    const chapter = state.chapters[state.currentChapterIndex];
    if (!chapter || state.slotElements.length === 0) return;

    const vp = els.readerViewport;
    const maxScroll = Math.max(1, vp.scrollHeight - vp.clientHeight);
    const ratio = Math.max(0, Math.min(1, vp.scrollTop / maxScroll));
    const percent = Math.round(ratio * 100);
    state.activeScrollRatio = ratio;

    els.percentIndicator.textContent = `${percent}%`;
    els.progressSlider.value = String(Math.round(ratio * 1000));

    const vpRect = vp.getBoundingClientRect();
    const hudOffset = getHudTopOffset();
    const anchorY = vpRect.top + hudOffset;
    const probeY = anchorY + Math.min(160, Math.max(28, vpRect.height * 0.2));
    let activeIdx = 0;
    let pageOffsetRatio = 0;

    if (vp.scrollTop + vp.clientHeight >= vp.scrollHeight - 6) {
      activeIdx = state.slotElements.length - 1;
      const lastRect = state.slotElements[activeIdx].getBoundingClientRect();
      if (lastRect.height > 0 && lastRect.top < anchorY) {
        pageOffsetRatio = Math.max(0, Math.min(0.92, (anchorY - lastRect.top) / lastRect.height));
      }
    } else {
      for (let i = 0; i < state.slotElements.length; i++) {
        const rect = state.slotElements[i].getBoundingClientRect();
        if (rect.top <= probeY) {
          activeIdx = i;
          if (rect.height > 0 && rect.top < anchorY) {
            pageOffsetRatio = Math.max(0, Math.min(0.92, (anchorY - rect.top) / rect.height));
          } else {
            pageOffsetRatio = 0;
          }
        } else {
          break;
        }
      }
    }

    state.activePageOffsetRatio = pageOffsetRatio;
    const prevActive = state.activePageIndex;
    setActivePageIndicator(activeIdx, chapter.pages.length);

    // 如果左侧边栏已打开且正在看“当前话图片”，自动让高亮页保持在视野内
    if (
      prevActive !== activeIdx &&
      els.sidebar.classList.contains('open') &&
      els.sidebarPages.classList.contains('active')
    ) {
      const activeItem = els.sidebarPagesList.querySelector(`.list-item[data-page-index="${activeIdx}"]`);
      if (activeItem) {
        activeItem.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }

    saveLocalChapterProgress(state.currentComicId, chapter, ratio, activeIdx, pageOffsetRatio);
    scheduleGalleryProgressSync(false);
  }

  /* ===== 作品识别与画廊收录 ===== */
  function deriveComicIdentity(fileListWithPaths, chapters, overrides = {}) {
    if (overrides.comicIdOverride && overrides.comicTitleOverride) {
      return {
        id: overrides.comicIdOverride,
        title: overrides.comicTitleOverride,
        sourceType: overrides.sourceTypeOverride || 'archive',
        sourceLocation: overrides.sourceLocationOverride || ''
      };
    }

    const hasFolderPaths = fileListWithPaths.some((item) => {
      const p = (item.relPath || '').replace(/\\/g, '/');
      return p.includes('/');
    });
    const archiveItems = fileListWithPaths.filter((item) => isArchiveName(item.file.name));

    if (hasFolderPaths) {
      const firstItem = fileListWithPaths.find((item) => (item.relPath || '').includes('/'));
      const firstPath = (firstItem?.relPath || '').replace(/\\/g, '/');
      const rootFolder = firstPath.split('/').filter(Boolean)[0] || chapters[0].title;
      const fullHint = firstItem && firstItem.file && firstItem.file.path ? String(firstItem.file.path) : rootFolder;
      return {
        id: `folder:${rootFolder}`,
        title: rootFolder,
        sourceType: 'folder',
        sourceLocation: fullHint
      };
    }

    if (archiveItems.length === 1) {
      const f = archiveItems[0].file;
      const base = stripExtension(f.name);
      return {
        id: `archive:${base}`,
        title: base,
        sourceType: 'archive',
        sourceLocation: (f && f.path) || archiveItems[0].relPath || f.name
      };
    }

    if (archiveItems.length > 1) {
      const names = archiveItems.map((a) => stripExtension(a.file.name)).sort(naturalCompare);
      const title = names.length <= 2 ? names.join(' · ') : `${names[0]} 等 ${names.length} 话`;
      const locs = archiveItems.map((a) => (a.file && a.file.path) || a.relPath || a.file.name).sort(naturalCompare);
      return {
        id: `archives:${names.join('|')}`,
        title,
        sourceType: 'archive',
        sourceLocation: locs.join(' ; ')
      };
    }

    const firstImgName = (chapters[0] && chapters[0].pages[0] && chapters[0].pages[0].name) || 'local';
    const title = chapters[0] ? chapters[0].title : '本地图片';
    const firstFile = fileListWithPaths[0] && fileListWithPaths[0].file;
    return {
      id: `images:${title}:${firstImgName}:${chapters.reduce((s, c) => s + c.pages.length, 0)}`,
      title,
      sourceType: 'images',
      sourceLocation: (firstFile && firstFile.path) || firstImgName
    };
  }

  async function ensureComicCover(comicId, chapters) {
    if (!window.ScrollToonGallery || !comicId || !chapters.length || !chapters[0].pages.length) return;
    try {
      const existing = await window.ScrollToonGallery.getComic(comicId);
      if (
        existing &&
        (existing.isCustomCover ||
          (existing.coverVersion === 6 &&
            existing.coverFormat === 'webp' &&
            (existing.hasCoverBlob || existing.coverDataUrl)))
      ) {
        return;
      }
      const firstBlob = await chapters[0].pages[0].loadBlob();
      const coverAsset = await window.ScrollToonGallery.generateCoverAsset(firstBlob);
      if (coverAsset) {
        await window.ScrollToonGallery.updateComicCover(comicId, coverAsset, false);
        if (!els.welcomeScreen.classList.contains('hidden')) {
          renderGallery();
        }
      }
    } catch (_) {}
  }

  async function setPageBlobAsCover(comicId, pageOrBlob) {
    if (!window.ScrollToonGallery || !comicId || !pageOrBlob) return;
    try {
      const blob = typeof pageOrBlob.loadBlob === 'function' ? await pageOrBlob.loadBlob() : pageOrBlob;
      const coverAsset = await window.ScrollToonGallery.generateCoverAsset(blob);
      if (!coverAsset) {
        showToast('生成封面失败，请换一张图片重试');
        return;
      }
      await window.ScrollToonGallery.updateComicCover(comicId, coverAsset, true);
      if (!els.welcomeScreen.classList.contains('hidden')) {
        await renderGallery();
      }
      showToast('已更新自定义封面');
    } catch (_) {
      showToast('设置封面失败');
    }
  }

  function clearCoverPickerUrls() {
    state.coverPickerBlobUrls.forEach((u) => URL.revokeObjectURL(u));
    state.coverPickerBlobUrls = [];
  }

  function closeCoverPickerModal() {
    state.coverPickerSessionGen += 1;
    clearCoverPickerUrls();
    state.coverPickerComicId = '';
    state.coverPickerChapters = [];
    els.coverPickerGrid.innerHTML = '';
    els.coverModal.classList.add('hidden');
  }

  async function renderCoverPickerChapter(chapterIndex) {
    const gen = state.coverPickerSessionGen;
    clearCoverPickerUrls();
    els.coverPickerGrid.innerHTML = '';

    const chapter = state.coverPickerChapters[chapterIndex];
    if (!chapter || !chapter.pages.length) {
      els.coverPickerStatus.textContent = '该章节暂无可选图片，可直接点击右侧「选择本地图片作为封面」';
      return;
    }

    const previewLimit = Math.min(chapter.pages.length, 48);
    els.coverPickerStatus.textContent =
      chapter.pages.length > previewLimit
        ? `点击任意图片设为封面（当前展示前 ${previewLimit} / ${chapter.pages.length} 张）：`
        : `点击任意图片设为封面（共 ${chapter.pages.length} 张）：`;

    for (let i = 0; i < previewLimit; i++) {
      if (gen !== state.coverPickerSessionGen) return;
      const page = chapter.pages[i];
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'cover-picker-item';
      item.title = page.name;

      const label = document.createElement('span');
      label.className = 'cover-picker-label';
      label.textContent = `#${i + 1}`;
      item.appendChild(label);

      item.addEventListener('click', async () => {
        const targetComicId = state.coverPickerComicId;
        await setPageBlobAsCover(targetComicId, page);
        closeCoverPickerModal();
      });

      els.coverPickerGrid.appendChild(item);

      // 异步加载缩略图
      page
        .loadBlob()
        .then((blob) => {
          if (gen !== state.coverPickerSessionGen || !item.isConnected) return;
          const url = URL.createObjectURL(blob);
          state.coverPickerBlobUrls.push(url);
          const img = document.createElement('img');
          img.src = url;
          img.alt = page.name;
          img.loading = 'lazy';
          item.insertBefore(img, label);
        })
        .catch(() => {});
    }
  }

  async function openCoverPickerModal(comic) {
    if (!comic) return;
    state.coverPickerSessionGen += 1;
    const gen = state.coverPickerSessionGen;
    clearCoverPickerUrls();
    state.coverPickerComicId = comic.id;
    state.coverPickerChapters = [];

    els.coverModalTitle.textContent = `自定义封面 · ${comic.title}`;
    els.coverChapterSelect.innerHTML = '';
    els.coverChapterSelect.disabled = true;
    els.coverPickerGrid.innerHTML = '';
    els.coverPickerStatus.textContent = '正在加载可选图片...';
    els.coverModal.classList.remove('hidden');

    let chapters = [];
    if (comic.id === state.currentComicId && state.chapters.length > 0) {
      chapters = state.chapters;
    } else if (comic.sourceType === 'demo') {
      chapters = await window.ScrollToonDemo.createDemoChapters();
    } else if (window.ScrollToonGallery) {
      const cachedFiles = await window.ScrollToonGallery.loadComicFiles(comic.id);
      if (cachedFiles && cachedFiles.length > 0) {
        const parsed = await parseChaptersFromFiles(cachedFiles);
        chapters = parsed.chapters;
      }
    }

    if (gen !== state.coverPickerSessionGen) return;

    state.coverPickerChapters = chapters;
    if (chapters.length === 0) {
      els.coverPickerStatus.textContent = '该作品未缓存内部图片，请点击右侧「选择本地图片作为封面」上传任意图片。';
      return;
    }

    chapters.forEach((ch, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = `${ch.title} (${ch.pages.length} 张)`;
      els.coverChapterSelect.appendChild(opt);
    });
    els.coverChapterSelect.disabled = chapters.length <= 1;
    const defaultIdx = Math.min(comic.lastChapterIndex || 0, chapters.length - 1);
    els.coverChapterSelect.value = String(defaultIdx);
    await renderCoverPickerChapter(defaultIdx);
  }

  /* ===== 文件 / 文件夹 / 压缩包解析 ===== */
  async function parseChaptersFromFiles(fileListWithPaths) {
    const archives = [];
    const groupedImages = new Map();
    let skippedUnsupported = 0;

    for (const item of fileListWithPaths) {
      const file = item.file;
      const relPath = (item.relPath || file.webkitRelativePath || file.name).replace(/\\/g, '/');

      if (isUnsupportedArchiveName(file.name)) {
        skippedUnsupported += 1;
        continue;
      }

      if (isArchiveName(file.name)) {
        archives.push({ file, relPath });
        continue;
      }

      if (window.ScrollToonZip.isImageFilename(relPath)) {
        const parts = relPath.split('/').filter(Boolean);
        const folderKey = parts.length > 1 ? parts.slice(0, -1).join('/') : '本地图片';
        if (!groupedImages.has(folderKey)) {
          groupedImages.set(folderKey, []);
        }
        groupedImages.get(folderKey).push({
          name: parts[parts.length - 1],
          relPath,
          loadBlob: async () => file
        });
      }
    }

    const chapters = [];

    // 1. 解析文件夹中的图片分组
    const folderKeys = Array.from(groupedImages.keys()).sort(naturalCompare);
    for (const key of folderKeys) {
      const imgs = groupedImages.get(key).sort((a, b) => naturalCompare(a.relPath, b.relPath));
      const segments = key.split('/');
      const displayTitle = segments.length > 1 ? segments.slice(1).join(' / ') : segments[0];
      chapters.push({
        id: `folder:${key}`,
        title: displayTitle,
        pages: imgs
      });
    }

    // 2. 解析所有 ZIP / CBZ 压缩包
    archives.sort((a, b) => naturalCompare(a.relPath, b.relPath));
    for (const arch of archives) {
      try {
        const entries = await window.ScrollToonZip.parseZipEntries(arch.file);
        if (entries.length === 0) continue;

        const subGroups = new Map();
        for (const entry of entries) {
          const norm = entry.name.replace(/\\/g, '/');
          const parts = norm.split('/').filter(Boolean);
          const dir = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
          if (!subGroups.has(dir)) subGroups.set(dir, []);
          subGroups.get(dir).push({ entry, norm });
        }

        const archiveBase = stripExtension(arch.file.name);
        if (subGroups.size > 1) {
          const dirKeys = Array.from(subGroups.keys()).sort(naturalCompare);
          for (const dir of dirKeys) {
            const list = subGroups.get(dir).sort((a, b) => naturalCompare(a.norm, b.norm));
            const subTitle = dir ? `${archiveBase} · ${dir}` : archiveBase;
            chapters.push({
              id: `zip:${arch.relPath}:${dir}`,
              title: subTitle,
              pages: list.map(({ entry, norm }) => ({
                name: norm,
                loadBlob: () => window.ScrollToonZip.extractZipEntryBlob(arch.file, entry)
              }))
            });
          }
        } else {
          entries.sort((a, b) => naturalCompare(a.name, b.name));
          chapters.push({
            id: `zip:${arch.relPath}`,
            title: archiveBase,
            pages: entries.map((entry) => ({
              name: entry.name,
              loadBlob: () => window.ScrollToonZip.extractZipEntryBlob(arch.file, entry)
            }))
          });
        }
      } catch (err) {
        showToast(err.message || `读取压缩包失败: ${arch.file.name}`, 3200);
      }
    }

    chapters.sort((a, b) => naturalCompare(a.title, b.title));
    return { chapters, skippedUnsupported };
  }

  async function buildChaptersFromFiles(fileListWithPaths, options = {}) {
    const { chapters, skippedUnsupported } = await parseChaptersFromFiles(fileListWithPaths);

    if (chapters.length === 0) {
      if (skippedUnsupported > 0) {
        showToast('暂仅原生支持 .zip / .cbz 压缩包与图片文件夹，RAR/7Z 请先转为 ZIP 或解压后拖入', 3600);
      } else {
        showToast('未检测到可用的漫画图片或 .zip / .cbz 压缩包', 2800);
      }
      return;
    }
    const identity = deriveComicIdentity(fileListWithPaths, chapters, options);
    state.currentComicId = identity.id;
    state.currentComicTitle = identity.title;
    state.chapters = chapters;

    let startChapterIndex = 0;
    if (window.ScrollToonGallery) {
      const savedRecord = await window.ScrollToonGallery.upsertComicFromSession({
        id: identity.id,
        title: identity.title,
        sourceType: identity.sourceType,
        sourceLocation: identity.sourceLocation,
        chapters,
        filesWithPaths: options.skipFileCacheWrite ? null : fileListWithPaths
      });
      if (
        savedRecord &&
        typeof savedRecord.lastChapterIndex === 'number' &&
        savedRecord.lastChapterIndex >= 0 &&
        savedRecord.lastChapterIndex < chapters.length
      ) {
        startChapterIndex = savedRecord.lastChapterIndex;
      }
    }

    await openChapter(startChapterIndex, options.restoreSaved !== false);
    ensureComicCover(identity.id, chapters);
    showToast(`已加载「${identity.title}」· 共 ${chapters.length} 话`);
  }

  async function collectDroppedEntries(dataTransfer) {
    const items = Array.from(dataTransfer.items || []);
    const collected = [];

    async function readDirectoryEntries(dirReader) {
      const all = [];
      while (true) {
        const batch = await new Promise((resolve, reject) => {
          dirReader.readEntries(resolve, reject);
        });
        if (!batch || batch.length === 0) break;
        all.push(...batch);
      }
      return all;
    }

    async function traverseEntry(entry, prefix = '') {
      if (entry.isFile) {
        const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
        collected.push({ file, relPath: prefix + entry.name });
      } else if (entry.isDirectory) {
        const reader = entry.createReader();
        const children = await readDirectoryEntries(reader);
        for (const child of children) {
          await traverseEntry(child, `${prefix}${entry.name}/`);
        }
      }
    }

    const entries = items
      .map((item) => (typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null))
      .filter(Boolean);

    if (entries.length > 0) {
      for (const entry of entries) {
        await traverseEntry(entry, '');
      }
      return collected;
    }

    return Array.from(dataTransfer.files || []).map((file) => ({
      file,
      relPath: file.webkitRelativePath || file.name
    }));
  }

  async function loadDemo(restoreSaved = true) {
    showToast('正在生成示例条漫...', 1500);
    const chapters = await window.ScrollToonDemo.createDemoChapters();
    const comicId = 'demo:scrolltoon-ep01';
    const comicTitle = '星穹回廊 (示例)';

    state.currentComicId = comicId;
    state.currentComicTitle = comicTitle;
    state.chapters = chapters;

    if (window.ScrollToonGallery) {
      await window.ScrollToonGallery.upsertComicFromSession({
        id: comicId,
        title: comicTitle,
        sourceType: 'demo',
        sourceLocation: '内置示例条漫',
        chapters,
        filesWithPaths: null
      });
    }

    await openChapter(0, restoreSaved);
    ensureComicCover(comicId, chapters);
    showToast('示例条漫已就绪，已自动收录到画廊并保留阅读进度');
  }

  /* ===== 事件绑定 ===== */
  function bindEvents() {
    loadPrefs();
    applyTheme(state.theme, false);
    els.autoscrollSpeed.value = String(state.autoScrollSpeed);
    applyWidth(state.width, state.fitFull);
    applyGalleryCardHeight(state.galleryCardHeight);

    els.btnSidebar.addEventListener('click', () => toggleSidebar());
    els.btnCloseSidebar.addEventListener('click', () => toggleSidebar(false));
    els.sidebarBackdrop.addEventListener('click', () => toggleSidebar(false));

    els.tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => switchSidebarTab(btn.dataset.tab));
    });

    els.btnLocatePage.addEventListener('click', () => {
      scrollSidebarActivePageIntoView(false);
      if (isReaderVisible()) {
        jumpToPage(state.activePageIndex, { closeSidebarOnMobile: false, scrollSidebar: true });
      }
    });

    els.btnHome.addEventListener('click', () => showWelcome(true));
    els.btnGallery.addEventListener('click', () => {
      if (isReaderVisible()) {
        showWelcome(true);
      } else if (state.chapters.length > 0 && state.currentChapterIndex >= 0) {
        resumeCurrentReading();
      } else {
        els.readerViewport.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
    els.btnResumeCurrent.addEventListener('click', () => resumeCurrentReading());

    if (els.galleryHeightSlider) {
      els.galleryHeightSlider.addEventListener('input', (e) => {
        applyGalleryCardHeight(Number(e.target.value));
      });
    }

    if (els.btnExportJson) {
      els.btnExportJson.addEventListener('click', async () => {
        if (!window.ScrollToonGallery || !window.ScrollToonGallery.exportLibraryJson) return;
        try {
          const { jsonText, count, portablePath } = await window.ScrollToonGallery.exportLibraryJson();
          const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          const dateTag = new Date().toISOString().slice(0, 10);
          a.href = url;
          a.download = `scrolltoon-library-${dateTag}.json`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1500);
          showToast(
            portablePath
              ? `已导出 ${count} 部漫画信息为 JSON（并已同步到 data/library.json）`
              : `已导出 ${count} 部漫画信息为 JSON`
          );
        } catch (_) {
          showToast('导出 JSON 失败');
        }
      });
    }

    els.btnClearGallery.addEventListener('click', async () => {
      if (!window.ScrollToonGallery) return;
      await window.ScrollToonGallery.clearAll();
      renderGallery();
      showToast('已清空画廊记录');
    });

    const triggerFolder = () => {
      els.inputFolder.value = '';
      els.inputFolder.click();
    };
    const triggerArchive = () => {
      els.inputFiles.value = '';
      els.inputFiles.click();
    };

    els.btnOpenFolder.addEventListener('click', triggerFolder);
    els.welcomeFolderBtn.addEventListener('click', triggerFolder);
    els.btnOpenArchive.addEventListener('click', triggerArchive);
    els.welcomeArchiveBtn.addEventListener('click', triggerArchive);
    els.welcomeDemoBtn.addEventListener('click', () => loadDemo(true));

    els.inputFolder.addEventListener('change', (e) => {
      const files = Array.from(e.target.files || []).map((file) => ({
        file,
        relPath: file.webkitRelativePath || file.name
      }));
      if (files.length > 0) buildChaptersFromFiles(files);
    });

    els.inputFiles.addEventListener('change', (e) => {
      const files = Array.from(e.target.files || []).map((file) => ({
        file,
        relPath: file.name
      }));
      if (files.length > 0) buildChaptersFromFiles(files);
    });

    // 章节切换
    els.chapterSelect.addEventListener('change', (e) => {
      const idx = Number(e.target.value);
      if (!Number.isNaN(idx)) openChapter(idx, true);
    });
    els.btnPrevChapter.addEventListener('click', () => openChapter(state.currentChapterIndex - 1, true));
    els.btnNextChapter.addEventListener('click', () => openChapter(state.currentChapterIndex + 1, true));
    els.btnEndPrev.addEventListener('click', () => openChapter(state.currentChapterIndex - 1, true));
    els.btnEndNext.addEventListener('click', () => openChapter(state.currentChapterIndex + 1, true));
    els.btnEndTop.addEventListener('click', () => {
      els.readerViewport.scrollTo({ top: 0, behavior: 'smooth' });
    });

    // 宽度调节
    els.widthSlider.addEventListener('input', (e) => {
      applyWidth(Number(e.target.value), false);
    });
    els.btnWidthDec.addEventListener('click', () => {
      applyWidth(state.width - 40, false);
    });
    els.btnWidthInc.addEventListener('click', () => {
      applyWidth(state.width + 40, false);
    });
    els.btnWidthFit.addEventListener('click', () => {
      applyWidth(state.width, !state.fitFull);
    });

    // 进度条拖动
    els.progressSlider.addEventListener('input', (e) => {
      cancelJumpStabilizer();
      const ratio = Number(e.target.value) / 1000;
      const max = Math.max(1, els.readerViewport.scrollHeight - els.readerViewport.clientHeight);
      els.readerViewport.scrollTop = ratio * max;
    });

    // 滚动监听
    els.readerViewport.addEventListener(
      'scroll',
      () => {
        if (!isReaderVisible()) return;
        if (state.scrollRafPending) return;
        state.scrollRafPending = true;
        requestAnimationFrame(() => {
          state.scrollRafPending = false;
          updateScrollMetrics();
        });
      },
      { passive: true }
    );

    // 点击漫画主体切换 HUD 显隐
    els.stripContainer.addEventListener('click', () => {
      toggleHud();
    });

    els.btnHideHud.addEventListener('click', () => toggleHud(true));
    els.btnTheme.addEventListener('click', cycleTheme);
    els.btnFullscreen.addEventListener('click', () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else {
        document.exitFullscreen().catch(() => {});
      }
    });

    els.btnAutoscroll.addEventListener('click', () => setAutoScroll(!state.autoScroll));
    els.autoscrollSpeed.addEventListener('change', (e) => {
      state.autoScrollSpeed = Number(e.target.value);
      savePrefs();
    });

    els.btnHelp.addEventListener('click', () => toggleHelpModal(true));
    els.btnCloseHelp.addEventListener('click', () => toggleHelpModal(false));
    els.helpModal.addEventListener('click', (e) => {
      if (e.target === els.helpModal) toggleHelpModal(false);
    });

    els.btnCloseCover.addEventListener('click', closeCoverPickerModal);
    els.coverModal.addEventListener('click', (e) => {
      if (e.target === els.coverModal) closeCoverPickerModal();
    });
    els.coverChapterSelect.addEventListener('change', (e) => {
      const idx = Number(e.target.value);
      if (!Number.isNaN(idx)) renderCoverPickerChapter(idx);
    });
    els.btnUploadCover.addEventListener('click', () => {
      els.inputCoverImage.value = '';
      els.inputCoverImage.click();
    });
    els.inputCoverImage.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      const comicId = state.coverPickerComicId;
      if (!file || !comicId) return;
      await setPageBlobAsCover(comicId, file);
      closeCoverPickerModal();
    });

    // 页面隐藏或关闭前同步保存进度
    window.addEventListener('beforeunload', () => {
      if (isReaderVisible()) {
        updateScrollMetrics();
        scheduleGalleryProgressSync(true);
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && isReaderVisible()) {
        updateScrollMetrics();
        scheduleGalleryProgressSync(true);
      }
    });

    // 全局拖拽支持
    window.addEventListener('dragenter', (e) => {
      e.preventDefault();
      state.dragDepth += 1;
      els.dragOverlay.classList.remove('hidden');
    });

    window.addEventListener('dragover', (e) => {
      e.preventDefault();
    });

    window.addEventListener('dragleave', (e) => {
      e.preventDefault();
      state.dragDepth = Math.max(0, state.dragDepth - 1);
      if (state.dragDepth === 0) {
        els.dragOverlay.classList.add('hidden');
      }
    });

    window.addEventListener('drop', async (e) => {
      e.preventDefault();
      state.dragDepth = 0;
      els.dragOverlay.classList.add('hidden');
      if (!e.dataTransfer) return;

      showToast('正在解析拖入的内容...', 1800);
      const files = await collectDroppedEntries(e.dataTransfer);
      if (files.length > 0) {
        await buildChaptersFromFiles(files);
      }
    });

    // 键盘快捷键
    window.addEventListener('keydown', (e) => {
      if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) {
        if (e.key === 'Escape') e.target.blur();
        return;
      }

      if (e.key === 'Escape') {
        toggleHelpModal(false);
        closeCoverPickerModal();
        toggleSidebar(false);
        return;
      }

      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        toggleHelpModal();
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'h') {
        toggleHud();
      } else if (key === 'c') {
        toggleSidebar();
      } else if (key === 'g') {
        els.btnGallery.click();
      } else if (key === 't') {
        cycleTheme();
      } else if (key === 'a') {
        if (isReaderVisible()) setAutoScroll(!state.autoScroll);
      } else if (key === 'w') {
        applyWidth(state.width, !state.fitFull);
      } else if (key === 'f') {
        els.btnFullscreen.click();
      } else if (e.key === '[' || e.key === '-') {
        applyWidth(state.width - 40, false);
      } else if (e.key === ']' || e.key === '=') {
        applyWidth(state.width + 40, false);
      } else if (e.key === 'ArrowLeft') {
        if (isReaderVisible() && state.currentChapterIndex > 0) {
          openChapter(state.currentChapterIndex - 1, true);
        }
      } else if (e.key === 'ArrowRight') {
        if (isReaderVisible() && state.currentChapterIndex < state.chapters.length - 1) {
          openChapter(state.currentChapterIndex + 1, true);
        }
      } else if (e.key === ' ') {
        if (isReaderVisible()) {
          e.preventDefault();
          const step = els.readerViewport.clientHeight * 0.82;
          els.readerViewport.scrollBy({
            top: e.shiftKey ? -step : step,
            behavior: 'smooth'
          });
        }
      }
    });

    renderGallery();
  }

  document.addEventListener('DOMContentLoaded', bindEvents);
})();
