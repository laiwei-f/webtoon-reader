(function () {
  'use strict';

  const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });
  const STORAGE_PREFS_KEY = 'scrolltoon_prefs_v1';
  const STORAGE_PROGRESS_KEY = 'scrolltoon_progress_v1';
  const THEMES = ['dark', 'slate', 'paper'];
  const THEME_LABELS = { dark: '暗夜黑', slate: '柔雾灰', paper: '暖纸白' };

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
    tabBtns: document.querySelectorAll('.tab-btn'),
    btnHome: document.getElementById('btn-home'),
    currentTitle: document.getElementById('current-title'),
    btnPrevChapter: document.getElementById('btn-prev-chapter'),
    btnNextChapter: document.getElementById('btn-next-chapter'),
    chapterSelect: document.getElementById('chapter-select'),
    btnOpenFolder: document.getElementById('btn-open-folder'),
    btnOpenArchive: document.getElementById('btn-open-archive'),
    welcomeFolderBtn: document.getElementById('welcome-folder-btn'),
    welcomeArchiveBtn: document.getElementById('welcome-archive-btn'),
    welcomeDemoBtn: document.getElementById('welcome-demo-btn'),
    inputFolder: document.getElementById('input-folder'),
    inputFiles: document.getElementById('input-files'),
    btnTheme: document.getElementById('btn-theme'),
    btnFullscreen: document.getElementById('btn-fullscreen'),
    btnHelp: document.getElementById('btn-help'),
    btnCloseHelp: document.getElementById('btn-close-help'),
    helpModal: document.getElementById('help-modal'),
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
    chapters: [],
    currentChapterIndex: -1,
    activeBlobUrls: [],
    loadGeneration: 0,
    observer: null,
    slotElements: [],
    loadedSlots: new Set(),
    loadingSlots: new Set(),
    width: 780,
    fitFull: false,
    theme: 'dark',
    autoScroll: false,
    autoScrollSpeed: 2,
    autoScrollRaf: null,
    autoScrollLastTime: 0,
    toastTimer: null,
    scrollRafPending: false,
    dragDepth: 0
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
    } catch (_) {}
  }

  function savePrefs() {
    try {
      localStorage.setItem(
        STORAGE_PREFS_KEY,
        JSON.stringify({
          width: state.width,
          fitFull: state.fitFull,
          theme: state.theme,
          autoScrollSpeed: state.autoScrollSpeed
        })
      );
    } catch (_) {}
  }

  function saveChapterProgress(chapterTitle, ratio) {
    if (!chapterTitle) return;
    try {
      const raw = localStorage.getItem(STORAGE_PROGRESS_KEY);
      const map = raw ? JSON.parse(raw) : {};
      map[chapterTitle] = Math.max(0, Math.min(1, ratio));
      const keys = Object.keys(map);
      if (keys.length > 80) {
        delete map[keys[0]];
      }
      localStorage.setItem(STORAGE_PROGRESS_KEY, JSON.stringify(map));
    } catch (_) {}
  }

  function getChapterProgress(chapterTitle) {
    try {
      const raw = localStorage.getItem(STORAGE_PROGRESS_KEY);
      if (!raw) return 0;
      const map = JSON.parse(raw);
      return typeof map[chapterTitle] === 'number' ? map[chapterTitle] : 0;
    } catch (_) {
      return 0;
    }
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

    // 在调整宽度前后保持大致阅读比例位置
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

    if (state.currentChapterIndex >= 0 && prevRatio > 0.01) {
      requestAnimationFrame(() => {
        const nextMax = Math.max(1, vp.scrollHeight - vp.clientHeight);
        vp.scrollTop = prevRatio * nextMax;
      });
    }

    savePrefs();
  }

  /* ===== 侧边栏与弹窗 ===== */
  function toggleSidebar(force) {
    const open = typeof force === 'boolean' ? force : !els.sidebar.classList.contains('open');
    els.sidebar.classList.toggle('open', open);
    els.sidebarBackdrop.classList.toggle('open', open);
    els.sidebar.setAttribute('aria-hidden', open ? 'false' : 'true');
  }

  function switchSidebarTab(tabName) {
    els.tabBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    els.sidebarChapters.classList.toggle('active', tabName === 'chapters');
    els.sidebarPages.classList.toggle('active', tabName === 'pages');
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

  /* ===== 资源清理与渲染核心 ===== */
  function cleanupActiveChapter() {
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

  function showWelcome() {
    cleanupActiveChapter();
    state.chapters = [];
    state.currentChapterIndex = -1;
    els.welcomeScreen.classList.remove('hidden');
    els.stripWrapper.classList.add('hidden');
    els.currentTitle.textContent = '未加载漫画';
    els.chapterSelect.innerHTML = '<option value="">暂无章节</option>';
    els.chapterSelect.disabled = true;
    els.btnPrevChapter.disabled = true;
    els.btnNextChapter.disabled = true;
    els.pageIndicator.textContent = '0 / 0';
    els.percentIndicator.textContent = '0%';
    els.progressSlider.value = '0';
    renderSidebarLists();
    toggleHud(false);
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
        btn.innerHTML = `<span class="list-item-name"></span><span class="list-item-meta">${ch.pages.length} 张</span>`;
        btn.querySelector('.list-item-name').textContent = ch.title;
        btn.addEventListener('click', () => {
          openChapter(idx);
          toggleSidebar(false);
        });
        els.sidebarChapters.appendChild(btn);
      });
    }

    // 当前话图片列表
    const current = state.chapters[state.currentChapterIndex];
    if (!current) {
      els.sidebarPages.innerHTML = '<div class="empty-hint">暂无加载的图片。</div>';
    } else {
      els.sidebarPages.innerHTML = '';
      current.pages.forEach((p, idx) => {
        const btn = document.createElement('button');
        btn.className = 'list-item';
        btn.dataset.pageIndex = String(idx);
        btn.innerHTML = `<span class="list-item-name"></span><span class="list-item-meta">#${idx + 1}</span>`;
        btn.querySelector('.list-item-name').textContent = p.name.split('/').pop();
        btn.addEventListener('click', () => {
          const slot = state.slotElements[idx];
          if (slot) {
            slot.scrollIntoView({ behavior: 'smooth', block: 'start' });
            toggleSidebar(false);
          }
        });
        els.sidebarPages.appendChild(btn);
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
    } catch (err) {
      if (generation === state.loadGeneration) {
        slot.textContent = `加载失败: ${chapter.pages[index].name}`;
      }
    } finally {
      state.loadingSlots.delete(index);
    }
  }

  async function openChapter(index, restoreSaved = true) {
    if (index < 0 || index >= state.chapters.length) return;

    cleanupActiveChapter();
    state.currentChapterIndex = index;
    const chapter = state.chapters[index];
    const gen = state.loadGeneration;

    els.welcomeScreen.classList.add('hidden');
    els.stripWrapper.classList.remove('hidden');
    els.endOfChapter.classList.remove('hidden');
    els.currentTitle.textContent = chapter.title;
    els.endChapterLabel.textContent = `${chapter.title} · 共 ${chapter.pages.length} 张已读完`;

    applyWidth(state.width, state.fitFull);
    updateChapterControls();
    renderSidebarLists();

    // 生成占位节点（保证顺序严格一致且零缝隙）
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

    // 观察器按需预加载前后视口图片
    state.observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const idx = Number(entry.target.dataset.index);
            loadSlot(idx, gen);
            // 顺带预加载后面 2 张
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

    // 立即加载前 4 张保证首屏秒开
    await Promise.all([0, 1, 2, 3].map((i) => loadSlot(i, gen)));

    els.readerViewport.scrollTop = 0;
    if (restoreSaved) {
      const savedRatio = getChapterProgress(chapter.title);
      if (savedRatio > 0.03 && savedRatio < 0.98) {
        requestAnimationFrame(() => {
          const max = Math.max(1, els.readerViewport.scrollHeight - els.readerViewport.clientHeight);
          els.readerViewport.scrollTop = savedRatio * max;
        });
      }
    }
    updateScrollMetrics();
  }

  function updateScrollMetrics() {
    const chapter = state.chapters[state.currentChapterIndex];
    if (!chapter || state.slotElements.length === 0) return;

    const vp = els.readerViewport;
    const maxScroll = Math.max(1, vp.scrollHeight - vp.clientHeight);
    const ratio = Math.max(0, Math.min(1, vp.scrollTop / maxScroll));
    const percent = Math.round(ratio * 100);

    els.percentIndicator.textContent = `${percent}%`;
    els.progressSlider.value = String(Math.round(ratio * 1000));

    // 查找当前视口中上部所在的图片索引
    const vpRect = vp.getBoundingClientRect();
    const probeY = vpRect.top + vpRect.height * 0.28;
    let activeIdx = 0;

    for (let i = 0; i < state.slotElements.length; i++) {
      const rect = state.slotElements[i].getBoundingClientRect();
      if (rect.top <= probeY) {
        activeIdx = i;
      } else {
        break;
      }
    }

    els.pageIndicator.textContent = `${activeIdx + 1} / ${chapter.pages.length}`;

    const pageItems = els.sidebarPages.querySelectorAll('.list-item');
    pageItems.forEach((item, i) => {
      item.classList.toggle('active', i === activeIdx);
    });

    saveChapterProgress(chapter.title, ratio);
  }

  /* ===== 文件 / 文件夹 / 压缩包解析 ===== */
  async function buildChaptersFromFiles(fileListWithPaths) {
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

        // 判断压缩包内部是否还分了多层子目录（且有多话）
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

    if (chapters.length === 0) {
      if (skippedUnsupported > 0) {
        showToast('暂仅原生支持 .zip / .cbz 压缩包与图片文件夹，RAR/7Z 请先转为 ZIP 或解压后拖入', 3600);
      } else {
        showToast('未检测到可用的漫画图片或 .zip / .cbz 压缩包', 2800);
      }
      return;
    }

    chapters.sort((a, b) => naturalCompare(a.title, b.title));
    state.chapters = chapters;
    await openChapter(0);
    showToast(`已加载 ${chapters.length} 个章节，共 ${chapters[0].pages.length} 张图片`);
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

  async function loadDemo() {
    showToast('正在生成示例条漫...', 1500);
    const chapters = await window.ScrollToonDemo.createDemoChapters();
    state.chapters = chapters;
    await openChapter(0, false);
    showToast('示例条漫已就绪，请滚动测试零缝隙拼接与下方调宽滑块');
  }

  /* ===== 事件绑定 ===== */
  function bindEvents() {
    loadPrefs();
    applyTheme(state.theme, false);
    els.autoscrollSpeed.value = String(state.autoScrollSpeed);
    applyWidth(state.width, state.fitFull);

    els.btnSidebar.addEventListener('click', () => toggleSidebar());
    els.btnCloseSidebar.addEventListener('click', () => toggleSidebar(false));
    els.sidebarBackdrop.addEventListener('click', () => toggleSidebar(false));

    els.tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => switchSidebarTab(btn.dataset.tab));
    });

    els.btnHome.addEventListener('click', () => showWelcome());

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
    els.welcomeDemoBtn.addEventListener('click', loadDemo);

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
      if (!Number.isNaN(idx)) openChapter(idx);
    });
    els.btnPrevChapter.addEventListener('click', () => openChapter(state.currentChapterIndex - 1));
    els.btnNextChapter.addEventListener('click', () => openChapter(state.currentChapterIndex + 1));
    els.btnEndPrev.addEventListener('click', () => openChapter(state.currentChapterIndex - 1));
    els.btnEndNext.addEventListener('click', () => openChapter(state.currentChapterIndex + 1));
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
      const ratio = Number(e.target.value) / 1000;
      const max = Math.max(1, els.readerViewport.scrollHeight - els.readerViewport.clientHeight);
      els.readerViewport.scrollTop = ratio * max;
    });

    // 滚动监听
    els.readerViewport.addEventListener(
      'scroll',
      () => {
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
      } else if (key === 't') {
        cycleTheme();
      } else if (key === 'a') {
        if (state.currentChapterIndex >= 0) setAutoScroll(!state.autoScroll);
      } else if (key === 'w') {
        applyWidth(state.width, !state.fitFull);
      } else if (key === 'f') {
        els.btnFullscreen.click();
      } else if (e.key === '[' || e.key === '-') {
        applyWidth(state.width - 40, false);
      } else if (e.key === ']' || e.key === '=') {
        applyWidth(state.width + 40, false);
      } else if (e.key === 'ArrowLeft') {
        if (state.currentChapterIndex > 0) openChapter(state.currentChapterIndex - 1);
      } else if (e.key === 'ArrowRight') {
        if (state.currentChapterIndex >= 0 && state.currentChapterIndex < state.chapters.length - 1) {
          openChapter(state.currentChapterIndex + 1);
        }
      } else if (e.key === ' ') {
        if (state.currentChapterIndex >= 0) {
          e.preventDefault();
          const step = els.readerViewport.clientHeight * 0.82;
          els.readerViewport.scrollBy({
            top: e.shiftKey ? -step : step,
            behavior: 'smooth'
          });
        }
      }
    });
  }

  document.addEventListener('DOMContentLoaded', bindEvents);
})();
