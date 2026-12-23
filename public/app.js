(() => {
  'use strict';

  const STORAGE_KEY = 'cloud_notes_state_v1';
  const AUTH_KEY = 'cloud_notes_auth_token_v1';
  const THEME_KEY = 'cloud_notes_theme_v1';
  const FONT_KEY = 'cloud_notes_font_size_v1';
  const LAYOUT_KEY = 'cloud_notes_desktop_layout_v1';
  const DICT_MODE_KEY = 'cloud_notes_dict_mode_v1';

  const DEFAULT_NOTE_CONTENT = `欢迎使用云端备忘录
这是一款专为 Windows 与 iPhone 打造的纯文本丝滑备忘录，配色温和护眼，电脑与手机界面统一。

今日待办清单（点击圆圈打勾，最先打勾的沉在最底，后续依次排在倒数第二）：
- [ ] 试试点击前面的圆圈，体验自动沉底效果
- [ ] 在手机端直接轻触下方任意英文单词，查看有道解析
- [ ] 在弹出的英文例句里，继续点击不认识的单词体验连环递归查词
- [x] 已完成事项会自动整理在下方，再次点击可取消勾选

双语阅读测试：
Good tools help us capture thoughts with remarkable efficiency and clarity.
Consistency matters more than perfection when building a daily habit.`;

  // ---------------- DOM 引用 ----------------
  const authGate = document.getElementById('authGate');
  const authPasswordInput = document.getElementById('authPasswordInput');
  const authSubmitBtn = document.getElementById('authSubmitBtn');
  const authError = document.getElementById('authError');

  const dropOverlay = document.getElementById('dropOverlay');
  const appShell = document.getElementById('appShell');
  const sidebarBackdrop = document.getElementById('sidebarBackdrop');
  const openSidebarMobileBtn = document.getElementById('openSidebarMobileBtn');
  const closeSidebarMobileBtn = document.getElementById('closeSidebarMobileBtn');

  const folderList = document.getElementById('folderList');
  const newFolderBtn = document.getElementById('newFolderBtn');
  const vocabBookBtn = document.getElementById('vocabBookBtn');
  const vocabCount = document.getElementById('vocabCount');
  const exportAllBtn = document.getElementById('exportAllBtn');
  const themeToggleBtn = document.getElementById('themeToggleBtn');

  const currentFolderName = document.getElementById('currentFolderName');
  const importFilesBtn = document.getElementById('importFilesBtn');
  const importFileInput = document.getElementById('importFileInput');
  const newNoteBtn = document.getElementById('newNoteBtn');
  const searchInput = document.getElementById('searchInput');
  const syncDot = document.getElementById('syncDot');
  const syncStatusText = document.getElementById('syncStatusText');
  const noteCountText = document.getElementById('noteCountText');
  const noteList = document.getElementById('noteList');

  const backToListBtn = document.getElementById('backToListBtn');
  const toggleFoldersBtn = document.getElementById('toggleFoldersBtn');
  const toggleFocusBtn = document.getElementById('toggleFocusBtn');
  const toggleTodoBtn = document.getElementById('toggleTodoBtn');
  const clearDoneBtn = document.getElementById('clearDoneBtn');
  const pinNoteBtn = document.getElementById('pinNoteBtn');
  const fontSizeBtn = document.getElementById('fontSizeBtn');
  const exportNoteBtn = document.getElementById('exportNoteBtn');
  const deleteNoteBtn = document.getElementById('deleteNoteBtn');
  const restoreNoteBtn = document.getElementById('restoreNoteBtn');

  const editorEmptyState = document.getElementById('editorEmptyState');
  const editorContainer = document.getElementById('editorContainer');
  const noteMetaLine = document.getElementById('noteMetaLine');
  const linesEditor = document.getElementById('linesEditor');
  const lookupReader = document.getElementById('lookupReader');

  const mobileEditorBar = document.getElementById('mobileEditorBar');
  const mobileTodoBtn = document.getElementById('mobileTodoBtn');
  const mobileEditBtn = document.getElementById('mobileEditBtn');
  const mobileVocabBtn = document.getElementById('mobileVocabBtn');
  const mobileDoneBtn = document.getElementById('mobileDoneBtn');

  const modalBackdrop = document.getElementById('modalBackdrop');
  const wordModal = document.getElementById('wordModal');
  const wordHistoryBar = document.getElementById('wordHistoryBar');
  const wordBackBtn = document.getElementById('wordBackBtn');
  const wordBreadcrumb = document.getElementById('wordBreadcrumb');
  const wordSpeakBtn = document.getElementById('wordSpeakBtn');
  const modalWord = document.getElementById('modalWord');
  const modalPhonetic = document.getElementById('modalPhonetic');
  const modalSource = document.getElementById('modalSource');
  const modalMeanings = document.getElementById('modalMeanings');
  const modalWordForms = document.getElementById('modalWordForms');
  const modalPhrases = document.getElementById('modalPhrases');
  const modalExamples = document.getElementById('modalExamples');
  const modalAiView = document.getElementById('modalAiView');
  const modalClassicView = document.getElementById('modalClassicView');
  const dictModeBtn = document.getElementById('dictModeBtn');
  const modalDictModeBtn = document.getElementById('modalDictModeBtn');
  const closeWordModalBtn = document.getElementById('closeWordModalBtn');

  const vocabModal = document.getElementById('vocabModal');
  const vocabModalList = document.getElementById('vocabModalList');
  const closeVocabModalBtn = document.getElementById('closeVocabModalBtn');

  const confirmDeleteModal = document.getElementById('confirmDeleteModal');
  const confirmDeleteTitle = document.getElementById('confirmDeleteTitle');
  const confirmDeleteDesc = document.getElementById('confirmDeleteDesc');
  const cancelDeleteBtn = document.getElementById('cancelDeleteBtn');
  const confirmDeleteBtn = document.getElementById('confirmDeleteBtn');

  // ---------------- 应用状态 ----------------
  const state = {
    folders: [],
    notes: [],
    vocab: {},
    activeFolderId: 'all', // 'all' | 'trash' | folder.id
    activeNoteId: null,
    searchQuery: '',
    isMobileEditing: false, // 手机端默认阅读查词态（不弹键盘）；点中文/空白/编辑后进入打字态；电脑端始终编辑态
    focusedLineIndex: 0,
    wordStack: [],
    syncTimer: null,
    isSyncing: false,
    authToken: localStorage.getItem(AUTH_KEY) || '',
    fontSizes: [15.5, 16.5, 18, 20],
    fontIndex: 1,
    desktopLayout: '3col', // '3col' | '2col' | '1col'
  };

  // ---------------- 工具函数 ----------------
  function genId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[ch]));
  }

  function formatRelativeTime(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    if (sameDay) return `${hh}:${mm}`;
    const m = d.getMonth() + 1;
    const day = d.getDate();
    if (d.getFullYear() === now.getFullYear()) return `${m}月${day}日`;
    return `${d.getFullYear()}/${m}/${day}`;
  }

  function formatFullTime(ts) {
    const d = new Date(ts || Date.now());
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const day = d.getDate();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${y}年${m}月${day}日 ${hh}:${mm}`;
  }

  function extractTitleAndPreview(content) {
    const rawLines = String(content || '').split('\n');
    let title = '新建备忘录';
    let preview = '无附加文本';
    let titleFound = false;

    for (const line of rawLines) {
      const cleaned = line.replace(/^\s*-\s*\[[ xX]\]\s*/, '').trim();
      if (!cleaned) continue;
      if (!titleFound) {
        title = cleaned;
        titleFound = true;
      } else {
        preview = cleaned;
        break;
      }
    }
    return { title, preview };
  }

  function parseLines(content) {
    const raw = String(content ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    return raw.map((line) => {
      const m = line.match(/^\s*-\s*\[([ xX])\]\s?(.*)$/);
      if (m) {
        return { type: 'todo', checked: m[1].toLowerCase() === 'x', text: m[2] };
      }
      return { type: 'text', checked: false, text: line };
    });
  }

  function serializeLines(lines) {
    return lines
      .map((l) => (l.type === 'todo' ? `- [${l.checked ? 'x' : ' '}] ${l.text}` : l.text))
      .join('\n');
  }

  function buildSlimVocab(vocabObj) {
    const slim = {};
    if (!vocabObj || typeof vocabObj !== 'object') return slim;
    for (const [k, v] of Object.entries(vocabObj)) {
      if (!v || !v.word) continue;
      slim[k] = {
        word: v.word,
        phonetic: v.phonetic || '',
        meanings: Array.isArray(v.meanings) ? v.meanings : [],
        hasAi: Boolean(v.hasAi || (v.ai && v.ai.version === 2)),
        fullFetched: Boolean(v.fullFetched),
        createdAt: v.createdAt || v.updatedAt || Date.now(),
        queryCount: Number(v.queryCount || 1),
        updatedAt: v.updatedAt || Date.now(),
      };
    }
    return slim;
  }

  function saveLocalState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        folders: state.folders,
        notes: state.notes,
        vocab: buildSlimVocab(state.vocab),
      }));
    } catch (_) {}
  }

  function loadLocalState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        state.folders = Array.isArray(parsed.folders) ? parsed.folders : [];
        state.notes = Array.isArray(parsed.notes) ? parsed.notes : [];
        state.vocab = parsed.vocab && typeof parsed.vocab === 'object' ? parsed.vocab : {};
      }
    } catch (_) {}

    if (state.folders.length === 0) {
      state.folders.push({ id: 'default', name: '备忘录', updatedAt: Date.now() });
    }
    if (state.notes.length === 0) {
      const now = Date.now();
      state.notes.push({
        id: genId('note'),
        folderId: state.folders[0].id,
        content: DEFAULT_NOTE_CONTENT,
        pinned: true,
        deleted: false,
        createdAt: now,
        updatedAt: now,
      });
    }
    saveLocalState();
  }

  function getActiveNote() {
    return state.notes.find((n) => n.id === state.activeNoteId) || null;
  }

  // ---------------- 云端同步与鉴权 ----------------
  function setSyncUI(status, text) {
    syncDot.className = `sync-dot ${status}`;
    syncStatusText.textContent = text;
  }

  async function apiFetch(path, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (state.authToken) {
      headers['X-Auth-Token'] = state.authToken;
    }
    const resp = await fetch(path, { ...options, headers });
    if (resp.status === 401) {
      showAuthGate();
      throw new Error('unauthorized');
    }
    return resp;
  }

  function showAuthGate() {
    authGate.classList.remove('hidden');
    authPasswordInput.focus();
  }

  async function submitAuth() {
    const pwd = authPasswordInput.value.trim();
    if (!pwd) return;
    authError.classList.add('hidden');
    try {
      const resp = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: pwd }),
      });
      if (!resp.ok) {
        authError.classList.remove('hidden');
        return;
      }
      const data = await resp.json();
      state.authToken = data.token || pwd;
      localStorage.setItem(AUTH_KEY, state.authToken);
      authGate.classList.add('hidden');
      await pullFromServer(true);
    } catch (_) {
      authError.textContent = '网络连接失败，请稍后重试';
      authError.classList.remove('hidden');
    }
  }

  const syncedVersions = {
    initialized: false,
    folders: Object.create(null),
    notes: Object.create(null),
    vocab: Object.create(null),
  };

  function vocabVersionSig(v) {
    if (!v) return '';
    return `${Number(v.updatedAt || 0)}:${Number(v.queryCount || 1)}:${v.fullFetched ? 1 : 0}:${v.hasAi || v.ai ? 1 : 0}`;
  }

  function recordSyncedSnapshot(remote) {
    if (!remote) return;
    syncedVersions.initialized = true;
    if (Array.isArray(remote.folders)) {
      for (const f of remote.folders) {
        if (f?.id) syncedVersions.folders[f.id] = Number(f.updatedAt || 0);
      }
    }
    if (Array.isArray(remote.notes)) {
      for (const n of remote.notes) {
        if (n?.id) syncedVersions.notes[n.id] = Number(n.updatedAt || 0);
      }
    }
    if (remote.vocab && typeof remote.vocab === 'object') {
      for (const [k, v] of Object.entries(remote.vocab)) {
        syncedVersions.vocab[k] = vocabVersionSig(v);
      }
    }
  }

  function schedulePushSync() {
    saveLocalState();
    setSyncUI('syncing', '正在同步...');
    clearTimeout(state.syncTimer);
    state.syncTimer = setTimeout(() => {
      pushToServer();
    }, 1500);
  }

  async function pushToServer() {
    if (!navigator.onLine) {
      setSyncUI('offline', '离线模式（联网后自动同步）');
      return;
    }

    const dirtyFolders = syncedVersions.initialized
      ? state.folders.filter((f) => Number(f.updatedAt || 0) > (syncedVersions.folders[f.id] || 0))
      : state.folders;
    const dirtyNotes = syncedVersions.initialized
      ? state.notes.filter((n) => Number(n.updatedAt || 0) > (syncedVersions.notes[n.id] || 0))
      : state.notes;

    const slimAllVocab = buildSlimVocab(state.vocab);
    const dirtyVocab = {};
    let dirtyVocabCount = 0;
    for (const [k, v] of Object.entries(slimAllVocab)) {
      if (!syncedVersions.initialized || vocabVersionSig(v) !== syncedVersions.vocab[k]) {
        dirtyVocab[k] = v;
        dirtyVocabCount++;
      }
    }

    if (syncedVersions.initialized && dirtyFolders.length === 0 && dirtyNotes.length === 0 && dirtyVocabCount === 0) {
      setSyncUI('synced', `已同步 · ${formatRelativeTime(Date.now())}`);
      return;
    }

    state.isSyncing = true;
    try {
      const resp = await apiFetch('/api/sync', {
        method: 'POST',
        body: JSON.stringify({
          folders: dirtyFolders,
          notes: dirtyNotes,
          vocab: dirtyVocab,
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        mergeRemoteData(data, false);
        setSyncUI('synced', `已同步 · ${formatRelativeTime(Date.now())}`);
      } else {
        setSyncUI('offline', '本地已保存（同步待重试）');
      }
    } catch (err) {
      if (err.message !== 'unauthorized') {
        setSyncUI('offline', '离线模式（已存本地）');
      }
    } finally {
      state.isSyncing = false;
    }
  }

  async function pullFromServer(initial = false) {
    if (!navigator.onLine || state.isSyncing) return;
    try {
      const resp = await apiFetch('/api/sync', { method: 'GET' });
      if (!resp.ok) return;
      const data = await resp.json();
      const hasRemoteNotes = Array.isArray(data.notes) && data.notes.length > 0;
      if (initial && !hasRemoteNotes && state.notes.length > 0) {
        await pushToServer();
        return;
      }
      const changed = mergeRemoteData(data, true);
      setSyncUI('synced', `已同步 · ${formatRelativeTime(Date.now())}`);
      if (changed) {
        renderAll(false);
      }
    } catch (err) {
      if (err.message !== 'unauthorized') {
        setSyncUI('offline', '离线模式（本地可用）');
      }
    }
  }

  function mergeRemoteData(remote, allowActiveNoteUpdate) {
    if (!remote) return false;
    let changed = false;

    if (Array.isArray(remote.folders) && remote.folders.length > 0) {
      const map = new Map(state.folders.map((f) => [f.id, f]));
      for (const rf of remote.folders) {
        const lf = map.get(rf.id);
        if (!lf || (rf.updatedAt || 0) > (lf.updatedAt || 0)) {
          map.set(rf.id, rf);
          changed = true;
        }
      }
      state.folders = Array.from(map.values());
    }

    if (Array.isArray(remote.notes)) {
      const map = new Map(state.notes.map((n) => [n.id, n]));
      for (const rn of remote.notes) {
        const ln = map.get(rn.id);
        if (!ln || (rn.updatedAt || 0) > (ln.updatedAt || 0)) {
          // 避免正在打字时粗暴覆盖当前焦点中的笔记，除非远端更新明显更新
          if (ln && rn.id === state.activeNoteId && !allowActiveNoteUpdate) continue;
          map.set(rn.id, rn);
          changed = true;
        }
      }
      state.notes = Array.from(map.values());
    }

    if (remote.vocab && typeof remote.vocab === 'object') {
      for (const [k, rv] of Object.entries(remote.vocab)) {
        const lv = state.vocab[k];
        if (
          !lv ||
          (rv.updatedAt || 0) > (lv.updatedAt || 0) ||
          (rv.fullFetched && !lv.fullFetched) ||
          (rv.ai && (!lv.ai || (rv.ai.version === 2 && lv.ai.version !== 2)))
        ) {
          const rvMeanings = Array.isArray(rv.meanings) && rv.meanings.length > 0 ? rv.meanings : (lv?.meanings || []);
          const rvExamples = Array.isArray(rv.examples) && rv.examples.length > 0 ? rv.examples : (lv?.examples || []);
          const rvPhrases = Array.isArray(rv.phrases) && rv.phrases.length > 0 ? rv.phrases : (lv?.phrases || []);
          const rvWordForms = Array.isArray(rv.wordForms) && rv.wordForms.length > 0 ? rv.wordForms : (lv?.wordForms || []);
          const mergedAi =
            rv.ai && rv.ai.version === 2
              ? rv.ai
              : lv?.ai && lv.ai.version === 2
                ? lv.ai
                : rv.ai || lv?.ai || null;
          state.vocab[k] = {
            ...(lv || {}),
            ...rv,
            phonetic: rv.phonetic || lv?.phonetic || '',
            meanings: rvMeanings,
            examples: rvExamples,
            phrases: rvPhrases,
            wordForms: rvWordForms,
            hasAi: Boolean(rv.hasAi || lv?.hasAi || mergedAi),
            ai: mergedAi,
            fullFetched: Boolean(rv.fullFetched || lv?.fullFetched),
            createdAt: lv?.createdAt || rv.createdAt || rv.updatedAt || Date.now(),
            queryCount: Math.max(Number(lv?.queryCount || 0), Number(rv.queryCount || 1)),
            updatedAt: Math.max(Number(lv?.updatedAt || 0), Number(rv.updatedAt || 0)),
          };
          changed = true;
        }
      }
    }

    recordSyncedSnapshot(remote);
    if (changed) saveLocalState();
    return changed;
  }

  // ---------------- 文件夹与列表渲染 ----------------
  function getFilteredNotes() {
    const q = state.searchQuery.trim().toLowerCase();
    return state.notes
      .filter((n) => {
        if (state.activeFolderId === 'trash') return Boolean(n.deleted);
        if (n.deleted) return false;
        if (state.activeFolderId !== 'all' && n.folderId !== state.activeFolderId) return false;
        if (q && !String(n.content || '').toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      });
  }

  function renderFolders() {
    folderList.innerHTML = '';

    const activeCount = state.notes.filter((n) => !n.deleted).length;
    const trashCount = state.notes.filter((n) => n.deleted).length;

    const addItem = (id, icon, name, count, deletable = false) => {
      const div = document.createElement('div');
      div.className = `folder-item${state.activeFolderId === id ? ' active' : ''}`;
      div.innerHTML = `
        <div class="folder-item-left">
          <span>${icon}</span>
          <span class="folder-item-name">${escapeHtml(name)}</span>
        </div>
        <span class="folder-item-count">${count}</span>
      `;
      if (deletable) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'folder-del-btn';
        del.title = '删除文件夹';
        del.textContent = '×';
        del.addEventListener('click', (e) => {
          e.stopPropagation();
          deleteFolder(id);
        });
        div.appendChild(del);
      }
      div.addEventListener('click', () => {
        state.activeFolderId = id;
        closeMobileSidebar();
        renderAll(false);
      });
      folderList.appendChild(div);
    };

    addItem('all', '🗂️', '全部备忘录', activeCount, false);

    const div1 = document.createElement('div');
    div1.className = 'folder-divider';
    folderList.appendChild(div1);

    for (const f of state.folders) {
      const cnt = state.notes.filter((n) => !n.deleted && n.folderId === f.id).length;
      addItem(f.id, '📁', f.name, cnt, state.folders.length > 1);
    }

    const div2 = document.createElement('div');
    div2.className = 'folder-divider';
    folderList.appendChild(div2);

    addItem('trash', '🗑️', '最近删除', trashCount, false);

    // 更新标题
    if (state.activeFolderId === 'all') currentFolderName.textContent = '全部备忘录';
    else if (state.activeFolderId === 'trash') currentFolderName.textContent = '最近删除';
    else {
      const match = state.folders.find((f) => f.id === state.activeFolderId);
      currentFolderName.textContent = match ? match.name : '全部备忘录';
    }

    vocabCount.textContent = String(Object.keys(state.vocab).length);
  }

  function renderNoteList() {
    const list = getFilteredNotes();
    noteCountText.textContent = `${list.length} 条`;
    noteList.innerHTML = '';

    if (list.length === 0) {
      noteList.innerHTML = `<div class="list-empty">${state.searchQuery ? '没有匹配的备忘录' : '暂无备忘录，点击右上角 ＋ 新建'}</div>`;
      return;
    }

    const pinned = list.filter((n) => n.pinned && !n.deleted);
    const others = list.filter((n) => !n.pinned || n.deleted);

    const renderGroup = (label, items) => {
      if (items.length === 0) return;
      if (label) {
        const h = document.createElement('div');
        h.className = 'list-section-label';
        h.textContent = label;
        noteList.appendChild(h);
      }
      for (const note of items) {
        const { title, preview } = extractTitleAndPreview(note.content);
        const card = document.createElement('div');
        card.className = `note-card${note.id === state.activeNoteId ? ' active' : ''}`;
        card.innerHTML = `
          <div class="note-card-title">${note.pinned && !note.deleted ? '<span>📌</span>' : ''}<span>${escapeHtml(title)}</span></div>
          <div class="note-card-sub">
            <span class="note-card-time">${formatRelativeTime(note.updatedAt)}</span>
            <span class="note-card-preview">${escapeHtml(preview)}</span>
          </div>
        `;
        card.addEventListener('click', () => selectNote(note.id, true));
        noteList.appendChild(card);
      }
    };

    if (pinned.length > 0) {
      renderGroup('置顶', pinned);
      renderGroup('备忘录', others);
    } else {
      renderGroup('', others);
    }
  }

  const CHECKMARK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#f2c037"></circle><path d="M6.8 12.6L10.3 16.1L17.4 8.2" fill="none" stroke="#000000" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"></path></svg>';
  const COPY_GREEN_CHECK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.8 12.6L10.3 16.1L17.4 8.2" fill="none" stroke="#34c759" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"></path></svg>';

  const todoCircleTimers = new WeakMap();
  const pendingSinkTimers = new Set();

  function clearPendingSinkTimers() {
    for (const id of pendingSinkTimers) {
      clearTimeout(id);
    }
    pendingSinkTimers.clear();
  }

  function copyLineTextToClipboard(text) {
    const clean = String(text || '').trim();
    if (!clean) return false;

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(clean).catch(() => {
        fallbackCopyText(clean);
      });
      return true;
    }
    return fallbackCopyText(clean);
  }

  function fallbackCopyText(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus({ preventScroll: true });
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (_) {
      return false;
    }
  }

  function handleTodoCircleClick(circle, idx, isChecked, noteId) {
    if (circle.dataset.sinkPending === '1') return;

    const note = getActiveNote();
    if (!note || note.deleted || note.id !== noteId) return;
    const lines = parseLines(note.content);
    const currentLine = lines[idx];
    if (!currentLine || currentLine.type !== 'todo') return;

    const prev = todoCircleTimers.get(circle);
    if (prev && Date.now() - prev.firstClickAt <= 2000) {
      // 2 秒内第 2 次点击：立刻切换为黄色实心圆勾（或取消完成），原地停顿 1 秒后再沉底移动
      clearTimeout(prev.resetTimer);
      todoCircleTimers.delete(circle);
      circle.dataset.sinkPending = '1';
      circle.classList.remove('copy-armed');

      const willCheck = !currentLine.checked;
      circle.classList.toggle('checked', willCheck);
      circle.innerHTML = willCheck ? CHECKMARK_SVG : '';

      const sinkTimer = setTimeout(() => {
        pendingSinkTimers.delete(sinkTimer);
        const latestNote = getActiveNote();
        if (!latestNote || latestNote.id !== noteId || latestNote.deleted) return;
        toggleTodoCheckedWithAutoSink(idx);
      }, 1000);
      pendingSinkTimers.add(sinkTimer);
      return;
    }

    // 第 1 次点击：0 毫秒立刻复制文本，并在圈圈内显示绿色小钩（持续 2 秒）
    copyLineTextToClipboard(currentLine.text);

    if (prev) clearTimeout(prev.resetTimer);
    circle.classList.add('copy-armed');
    circle.innerHTML = COPY_GREEN_CHECK_SVG;

    const resetTimer = setTimeout(() => {
      todoCircleTimers.delete(circle);
      if (circle.dataset.sinkPending === '1') return;
      circle.classList.remove('copy-armed');
      circle.classList.toggle('checked', isChecked);
      circle.innerHTML = isChecked ? CHECKMARK_SVG : '';
    }, 2000);

    todoCircleTimers.set(circle, { firstClickAt: Date.now(), resetTimer });
  }

  function isMobileViewport() {
    return window.matchMedia('(max-width: 820px)').matches;
  }

  function shouldUseLookupReader() {
    return isMobileViewport() && !state.isMobileEditing;
  }

  // ---------------- 编辑器渲染（行式纯文本 + 圆圈待办打勾沉底） ----------------
  function renderEditor(focusLineIdx = null, caretAtEnd = true, movedLineIdx = null) {
    clearPendingSinkTimers();
    const note = getActiveNote();
    const hasNote = Boolean(note);

    editorEmptyState.classList.toggle('hidden', hasNote);
    editorContainer.classList.toggle('hidden', !hasNote);
    mobileEditorBar.classList.toggle('hidden', !hasNote);

    if (!hasNote) {
      return;
    }

    const isTrash = Boolean(note.deleted);
    pinNoteBtn.classList.toggle('active', Boolean(note.pinned));
    pinNoteBtn.classList.toggle('hidden', isTrash);
    restoreNoteBtn.classList.toggle('hidden', !isTrash);
    deleteNoteBtn.title = isTrash ? '彻底永久删除' : '删除到最近删除';

    const useLookup = shouldUseLookupReader();
    toggleTodoBtn.classList.toggle('hidden', isTrash);
    clearDoneBtn.classList.toggle('hidden', isTrash);
    if (mobileEditBtn) mobileEditBtn.classList.toggle('hidden', state.isMobileEditing || isTrash);
    if (mobileDoneBtn) mobileDoneBtn.classList.toggle('hidden', !state.isMobileEditing);

    noteMetaLine.textContent = `${formatFullTime(note.updatedAt)}${isTrash ? ' · 已在最近删除中' : ''}`;

    const lines = parseLines(note.content);

    if (useLookup) {
      linesEditor.classList.add('hidden');
      lookupReader.classList.remove('hidden');
      renderLookupReader(lines, movedLineIdx);
      return;
    }

    linesEditor.classList.remove('hidden');
    lookupReader.classList.add('hidden');
    linesEditor.innerHTML = '';

    lines.forEach((line, idx) => {
      const row = document.createElement('div');
      row.className = 'line-row';
      if (idx === 0) row.classList.add('is-title');
      if (line.type === 'todo' && line.checked) row.classList.add('is-checked');
      if (movedLineIdx === idx) {
        row.classList.add('just-moved');
        setTimeout(() => row.classList.remove('just-moved'), 650);
      }

      if (line.type === 'todo') {
        const circle = document.createElement('button');
        circle.type = 'button';
        circle.className = `todo-circle${line.checked ? ' checked' : ''}`;
        circle.ariaLabel = line.checked ? '单击复制，2秒内再点取消完成' : '单击复制，2秒内再点标记完成';
        if (line.checked) circle.innerHTML = CHECKMARK_SVG;
        circle.addEventListener('mousedown', (e) => e.preventDefault());
        circle.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          handleTodoCircleClick(circle, idx, line.checked, note.id);
        });
        row.appendChild(circle);
      }

      const input = document.createElement('div');
      input.className = 'line-input';
      input.contentEditable = isTrash ? 'false' : 'true';
      input.spellcheck = false;
      input.dataset.index = String(idx);
      input.textContent = line.text;
      if (idx === 0) input.dataset.placeholder = '输入标题...';
      else if (line.type === 'todo') input.dataset.placeholder = '待办事项...';

      input.addEventListener('focus', () => {
        state.focusedLineIndex = idx;
      });

      input.addEventListener('input', () => {
        const currentLines = parseLines(note.content);
        if (!currentLines[idx]) return;
        currentLines[idx].text = input.textContent.replace(/\n/g, '');
        updateNoteContent(note, serializeLines(currentLines), false);
      });

      input.addEventListener('keydown', (e) => handleLineKeydown(e, idx, input));
      input.addEventListener('paste', (e) => handleLinePaste(e, idx, input));

      row.appendChild(input);
      linesEditor.appendChild(row);
    });

    if (focusLineIdx !== null) {
      const target = linesEditor.querySelector(`.line-input[data-index="${focusLineIdx}"]`);
      if (target) {
        focusContentEditable(target, caretAtEnd ? target.textContent.length : 0);
      }
    }
  }

  function focusContentEditable(el, offset) {
    el.focus();
    const sel = window.getSelection();
    if (!sel) return;
    const range = document.createRange();
    if (el.firstChild && el.firstChild.nodeType === Node.TEXT_NODE) {
      const clamped = Math.max(0, Math.min(offset, el.firstChild.textContent.length));
      range.setStart(el.firstChild, clamped);
      range.setEnd(el.firstChild, clamped);
    } else {
      range.selectNodeContents(el);
      range.collapse(false);
    }
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function getCaretOffset(el) {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return el.textContent.length;
    const range = sel.getRangeAt(0);
    const pre = range.cloneRange();
    pre.selectNodeContents(el);
    pre.setEnd(range.startContainer, range.startOffset);
    return pre.toString().length;
  }

  function handleLineKeydown(e, idx, el) {
    const note = getActiveNote();
    if (!note || note.deleted) return;
    const lines = parseLines(note.content);
    const curr = lines[idx];
    if (!curr) return;

    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      const offset = getCaretOffset(el);
      const before = curr.text.slice(0, offset);
      const after = curr.text.slice(offset);

      // 空待办行按回车：退出待办清单，变成普通行
      if (curr.type === 'todo' && curr.text.trim() === '') {
        curr.type = 'text';
        curr.checked = false;
        updateNoteContent(note, serializeLines(lines), true, idx, true);
        return;
      }

      curr.text = before;
      const nextLine = curr.type === 'todo'
        ? { type: 'todo', checked: false, text: after }
        : { type: 'text', checked: false, text: after };
      lines.splice(idx + 1, 0, nextLine);
      updateNoteContent(note, serializeLines(lines), true, idx + 1, false);
      return;
    }

    if (e.key === 'Backspace' && !e.isComposing) {
      const sel = window.getSelection();
      const isCollapsed = sel && sel.isCollapsed;
      const offset = getCaretOffset(el);
      if (isCollapsed && offset === 0) {
        e.preventDefault();
        if (curr.type === 'todo') {
          curr.type = 'text';
          curr.checked = false;
          updateNoteContent(note, serializeLines(lines), true, idx, false);
        } else if (idx > 0) {
          const prevLen = lines[idx - 1].text.length;
          lines[idx - 1].text += curr.text;
          lines.splice(idx, 1);
          updateNoteContent(note, serializeLines(lines), true, idx - 1, false);
          const target = linesEditor.querySelector(`.line-input[data-index="${idx - 1}"]`);
          if (target) focusContentEditable(target, prevLen);
        }
      }
      return;
    }

    if (e.key === 'ArrowUp' && idx > 0) {
      const target = linesEditor.querySelector(`.line-input[data-index="${idx - 1}"]`);
      if (target) {
        e.preventDefault();
        focusContentEditable(target, target.textContent.length);
      }
    } else if (e.key === 'ArrowDown' && idx < lines.length - 1) {
      const target = linesEditor.querySelector(`.line-input[data-index="${idx + 1}"]`);
      if (target) {
        e.preventDefault();
        focusContentEditable(target, 0);
      }
    }
  }

  function handleLinePaste(e, idx, el) {
    const note = getActiveNote();
    if (!note || note.deleted) return;
    const text = (e.clipboardData || window.clipboardData).getData('text/plain');
    if (!text || !text.includes('\n')) return;

    e.preventDefault();
    const lines = parseLines(note.content);
    const curr = lines[idx];
    const offset = getCaretOffset(el);
    const before = curr.text.slice(0, offset);
    const after = curr.text.slice(offset);

    const pastedLines = parseLines(text);
    if (pastedLines.length === 0) return;

    curr.text = before + pastedLines[0].text;
    const middle = pastedLines.slice(1);
    middle[middle.length - 1].text += after;
    lines.splice(idx + 1, 0, ...middle);
    updateNoteContent(note, serializeLines(lines), true, idx + middle.length, true);
  }

  // 核心丝滑特性：清单打勾自动沉底！
  function toggleTodoCheckedWithAutoSink(idx) {
    const note = getActiveNote();
    if (!note || note.deleted) return;
    const lines = parseLines(note.content);
    const target = lines[idx];
    if (!target || target.type !== 'todo') return;

    target.checked = !target.checked;

    // 找到包含当前行的连续待办区块 [start..end]
    let start = idx;
    while (start > 0 && lines[start - 1].type === 'todo') start -= 1;
    let end = idx;
    while (end < lines.length - 1 && lines[end + 1].type === 'todo') end += 1;

    const block = lines.slice(start, end + 1);
    const unchecked = block.filter((item) => !item.checked);
    const checked = block.filter((item) => item.checked);

    // 苹果备忘录顺序：最先打勾的留在最下面，新打勾的插在已完成区的最上面（即倒数第二、倒数第三...）
    const reordered = target.checked
      ? [...unchecked, target, ...checked.filter((x) => x !== target)]
      : [...unchecked.filter((x) => x !== target), target, ...checked];

    const newPos = start + reordered.indexOf(target);
    lines.splice(start, block.length, ...reordered);

    updateNoteContent(note, serializeLines(lines), true, null, false, newPos);
  }

  function toggleCurrentLineTodo() {
    const note = getActiveNote();
    if (!note || note.deleted) return;
    if (isMobileViewport()) state.isMobileEditing = true;
    const lines = parseLines(note.content);
    const idx = Math.max(0, Math.min(state.focusedLineIndex, lines.length - 1));
    if (lines[idx].type === 'todo') {
      lines[idx].type = 'text';
      lines[idx].checked = false;
    } else {
      lines[idx].type = 'todo';
      lines[idx].checked = false;
    }
    updateNoteContent(note, serializeLines(lines), true, idx, true);
  }

  function clearCompletedTodos() {
    const note = getActiveNote();
    if (!note || note.deleted) return;
    const lines = parseLines(note.content);
    const filtered = lines.filter((l) => !(l.type === 'todo' && l.checked));
    if (filtered.length === lines.length) return;
    if (filtered.length === 0) filtered.push({ type: 'text', checked: false, text: '' });
    updateNoteContent(note, serializeLines(filtered), true);
  }

  function updateNoteContent(note, newContent, rerenderEditor = false, focusLineIdx = null, caretAtEnd = true, movedLineIdx = null) {
    note.content = newContent;
    note.updatedAt = Date.now();
    renderNoteList();
    if (rerenderEditor) {
      renderEditor(focusLineIdx, caretAtEnd, movedLineIdx);
    }
    schedulePushSync();
  }

  // ---------------- 查词模式与递归查词弹窗 ----------------
  function appendEnglishWordSpans(container, text) {
    const regex = /([A-Za-z]+(?:['’-][A-Za-z]+)*)/g;
    let last = 0;
    let match;
    while ((match = regex.exec(text)) !== null) {
      if (match.index > last) {
        container.appendChild(document.createTextNode(text.slice(last, match.index)));
      }
      const span = document.createElement('span');
      span.className = 'en-word';
      span.dataset.word = match[1];
      span.textContent = match[1];
      container.appendChild(span);
      last = regex.lastIndex;
    }
    if (last < text.length) {
      container.appendChild(document.createTextNode(text.slice(last)));
    }
  }

  function renderLookupReader(lines, movedLineIdx = null) {
    lookupReader.innerHTML = '';
    lines.forEach((line, idx) => {
      const row = document.createElement('div');
      row.className = 'lookup-line';
      row.dataset.index = String(idx);
      if (idx === 0) row.classList.add('is-title');
      if (line.type === 'todo' && line.checked) row.classList.add('is-checked');
      if (movedLineIdx === idx) {
        row.classList.add('just-moved');
        setTimeout(() => row.classList.remove('just-moved'), 650);
      }

      if (line.type === 'todo') {
        const activeNote = getActiveNote();
        const circle = document.createElement('button');
        circle.type = 'button';
        circle.className = `todo-circle${line.checked ? ' checked' : ''}`;
        circle.ariaLabel = line.checked ? '单击复制，2秒内再点取消完成' : '单击复制，2秒内再点标记完成';
        if (line.checked) circle.innerHTML = CHECKMARK_SVG;
        circle.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (activeNote) handleTodoCircleClick(circle, idx, line.checked, activeNote.id);
        });
        row.appendChild(circle);
      }

      const textEl = document.createElement('div');
      textEl.className = 'lookup-line-text';
      if (line.text) appendEnglishWordSpans(textEl, line.text);
      else textEl.innerHTML = '&nbsp;';
      row.appendChild(textEl);
      lookupReader.appendChild(row);
    });
  }

  let wordSpeakSeq = 0;
  let activeWordAudio = null;

  function speakWordFallback(word, seq) {
    if (seq !== wordSpeakSeq || !('speechSynthesis' in window) || !word) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(word);
      u.lang = 'en-US';
      u.rate = 0.95;
      window.speechSynthesis.speak(u);
    } catch (_) {}
  }

  function speakEnglishWord(word) {
    const clean = String(word || '').trim();
    if (!clean) return;
    const seq = ++wordSpeakSeq;
    if (activeWordAudio) {
      try { activeWordAudio.pause(); } catch (_) {}
      activeWordAudio = null;
    }
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (_) {}
    }

    try {
      const audio = new Audio(`https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(clean)}&type=2`);
      activeWordAudio = audio;
      let fellBack = false;
      const onFail = () => {
        if (fellBack || seq !== wordSpeakSeq) return;
        fellBack = true;
        if (activeWordAudio === audio) activeWordAudio = null;
        speakWordFallback(clean, seq);
      };
      audio.onerror = onFail;
      audio.onended = () => {
        if (activeWordAudio === audio) activeWordAudio = null;
      };
      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(onFail);
      }
    } catch (_) {
      speakWordFallback(clean, seq);
    }
  }

  let returnToVocabOnWordClose = false;
  let savedVocabScrollTop = 0;
  let dictMode = localStorage.getItem(DICT_MODE_KEY) === 'youdao' ? 'youdao' : 'ai';

  function applyDictMode(mode) {
    dictMode = mode === 'youdao' ? 'youdao' : 'ai';
    localStorage.setItem(DICT_MODE_KEY, dictMode);
    const label = dictMode === 'ai' ? 'AI' : '网';
    const title = dictMode === 'ai' ? '查词模式：当前 AI（点击切换 网易）' : '查词模式：当前 网易（点击切换 AI）';
    for (const btn of [dictModeBtn, modalDictModeBtn]) {
      if (!btn) continue;
      btn.textContent = label;
      btn.title = title;
      btn.classList.toggle('mode-ai', dictMode === 'ai');
    }
  }

  function toggleDictMode() {
    applyDictMode(dictMode === 'ai' ? 'youdao' : 'ai');
    if (!wordModal.classList.contains('hidden') && state.wordStack.length > 0) {
      const currentWord = state.wordStack[state.wordStack.length - 1];
      lookupWord(currentWord, true, false);
    }
  }

  function openModal(modalEl) {
    wordModal.classList.add('hidden');
    vocabModal.classList.add('hidden');
    if (confirmDeleteModal) confirmDeleteModal.classList.add('hidden');
    modalBackdrop.classList.remove('hidden');
    modalEl.classList.remove('hidden');
  }

  function closeAllModals() {
    returnToVocabOnWordClose = false;
    savedVocabScrollTop = 0;
    modalBackdrop.classList.add('hidden');
    wordModal.classList.add('hidden');
    vocabModal.classList.add('hidden');
    if (confirmDeleteModal) confirmDeleteModal.classList.add('hidden');
  }

  function closeWordModal() {
    if (returnToVocabOnWordClose) {
      returnToVocabOnWordClose = false;
      openVocabModal(true);
      return;
    }
    closeAllModals();
  }

  function renderWordBreadcrumb() {
    if (state.wordStack.length <= 1) {
      wordHistoryBar.classList.add('hidden');
      return;
    }
    wordHistoryBar.classList.remove('hidden');
    wordBreadcrumb.textContent = state.wordStack.join(' › ');
  }

  async function lookupWord(word, pushToStack = true, countQuery = true) {
    const clean = String(word || '').replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '');
    if (!clean) return;
    const key = clean.toLowerCase();

    if (pushToStack) {
      const top = state.wordStack[state.wordStack.length - 1];
      if (!top || top.toLowerCase() !== key) {
        state.wordStack.push(clean);
      }
    } else {
      state.wordStack = [clean];
    }

    if (!vocabModal.classList.contains('hidden')) {
      returnToVocabOnWordClose = true;
      savedVocabScrollTop = vocabModalList.scrollTop;
    }

    if (countQuery) speakEnglishWord(clean);
    renderWordBreadcrumb();
    modalWord.textContent = clean;
    modalPhonetic.textContent = state.vocab[key]?.phonetic || '';
    modalSource.textContent = '';
    openModal(wordModal);

    if (dictMode === 'ai') {
      if (modalClassicView) modalClassicView.classList.add('hidden');
      if (modalAiView) {
        modalAiView.classList.remove('hidden');
        modalAiView.innerHTML = '<div class="modal-meanings">正在生成 AI 深度解析...</div>';
      }
      await lookupWordAI(clean, key, countQuery);
      return;
    }

    if (modalAiView) modalAiView.classList.add('hidden');
    if (modalClassicView) modalClassicView.classList.remove('hidden');
    modalMeanings.textContent = '正在查询有道词典...';
    if (modalWordForms) modalWordForms.innerHTML = '';
    if (modalPhrases) modalPhrases.innerHTML = '';
    modalExamples.innerHTML = '';

    // 1. 先查本地缓存词库（仅当内存已有完整详情时零等待；瘦身后的目录会自动去后端补全）
    const cached = state.vocab[key];
    const hasClassicDetails = Boolean(
      cached &&
      cached.meanings && cached.meanings.length > 0 &&
      ((cached.examples && cached.examples.length > 0) || (cached.phrases && cached.phrases.length > 0))
    );
    if (hasClassicDetails) {
      if (!cached.createdAt) cached.createdAt = cached.updatedAt || Date.now();
      if (countQuery) {
        cached.queryCount = (cached.queryCount || 1) + 1;
        cached.updatedAt = Date.now();
        schedulePushSync();
      }
      renderWordResult(cached, cached.fullFetched ? '本地词库' : '本地词库 · 补全中...');
      if (!cached.fullFetched) {
        refreshCachedWord(clean, key);
      }
      return;
    }

    // 2. 请求后端有道代理接口（本地预览走 PowerShell，线上走 Cloudflare Function）
    try {
      const resp = await apiFetch(`/api/word?word=${encodeURIComponent(clean)}`, { method: 'GET' });
      const data = await resp.json();
      if (state.wordStack[state.wordStack.length - 1]?.toLowerCase() !== key || dictMode !== 'youdao') return;
      if (data && data.entry) {
        const now = Date.now();
        const existing = state.vocab[key];
        const entry = {
          ...(existing || {}),
          word: data.entry.word || clean,
          phonetic: data.entry.phonetic || existing?.phonetic || '',
          meanings: Array.isArray(data.entry.meanings) ? data.entry.meanings : ['暂无中文释义'],
          examples: Array.isArray(data.entry.examples) ? data.entry.examples : [],
          phrases: Array.isArray(data.entry.phrases) ? data.entry.phrases : [],
          wordForms: Array.isArray(data.entry.wordForms) ? data.entry.wordForms : [],
          fullFetched: Boolean(data.entry.fullFetched ?? true),
          queryCount: existing ? (countQuery ? (existing.queryCount || 1) + 1 : (existing.queryCount || 1)) : 1,
          createdAt: existing?.createdAt || now,
          updatedAt: now,
        };
        state.vocab[key] = entry;
        vocabCount.textContent = String(Object.keys(state.vocab).length);
        renderWordResult(entry, data.cached ? '云端词库' : '有道词典');
        schedulePushSync();
      } else {
        modalMeanings.textContent = '暂未查到该词解析';
      }
    } catch (_) {
      if (state.wordStack[state.wordStack.length - 1]?.toLowerCase() === key && dictMode === 'youdao') {
        modalMeanings.textContent = '网络查询失败，请检查网络连接后重试';
      }
    }
  }

  async function lookupWordAI(clean, key, countQuery) {
    // 1. 优先命中当前页面内存缓存
    const cached = state.vocab[key];
    if (cached && cached.ai && cached.ai.version === 2) {
      if (!cached.createdAt) cached.createdAt = cached.updatedAt || Date.now();
      if (countQuery) {
        cached.queryCount = (cached.queryCount || 1) + 1;
        cached.updatedAt = Date.now();
        schedulePushSync();
      }
      renderAiResult(cached.ai, cached.phonetic || cached.ai.phonetic || '', 'AI 缓存', clean);
      return;
    }

    // 2. 查询本地 IndexedDB 离线大词典（0 延迟、无需联网）
    if (window.OfflineDict) {
      const offlineAi = await window.OfflineDict.get(key);
      if (state.wordStack[state.wordStack.length - 1]?.toLowerCase() !== key || dictMode !== 'ai') return;
      if (offlineAi && offlineAi.version === 2) {
        const now = Date.now();
        const existing = state.vocab[key];
        const entry = {
          ...(existing || {}),
          word: existing?.word || clean,
          phonetic: existing?.phonetic || offlineAi.phonetic || '',
          meanings: existing?.meanings?.length ? existing.meanings : (offlineAi.meanings || ['暂无中文释义']),
          hasAi: true,
          ai: offlineAi,
          fullFetched: Boolean(existing?.fullFetched),
          queryCount: existing ? (countQuery ? (existing.queryCount || 1) + 1 : (existing.queryCount || 1)) : 1,
          createdAt: existing?.createdAt || now,
          updatedAt: now,
        };
        state.vocab[key] = entry;
        vocabCount.textContent = String(Object.keys(state.vocab).length);
        renderAiResult(offlineAi, entry.phonetic, '离线词典', clean);
        if (!existing || countQuery) schedulePushSync();
        return;
      }
    }

    // 3. 兜底请求云端 /api/word-ai（超纲词实时调 Gemini，并顺手写入 IndexedDB）
    try {
      const resp = await apiFetch(`/api/word-ai?word=${encodeURIComponent(clean)}`, { method: 'GET' });
      const data = await resp.json();
      if (state.wordStack[state.wordStack.length - 1]?.toLowerCase() !== key || dictMode !== 'ai') return;
      if (resp.ok && data && data.ai) {
        const now = Date.now();
        const existing = state.vocab[key];
        const entry = {
          ...(existing || {}),
          word: existing?.word || clean,
          phonetic: data.phonetic || existing?.phonetic || data.ai.phonetic || '',
          meanings: existing?.meanings?.length ? existing.meanings : (data.ai.meanings || ['暂无中文释义']),
          examples: existing?.examples?.length ? existing.examples : (data.ai.examples || []),
          phrases: existing?.phrases || [],
          wordForms: existing?.wordForms || [],
          hasAi: true,
          ai: data.ai,
          fullFetched: Boolean(existing?.fullFetched),
          queryCount: existing ? (countQuery ? (existing.queryCount || 1) + 1 : (existing.queryCount || 1)) : 1,
          createdAt: existing?.createdAt || now,
          updatedAt: now,
        };
        state.vocab[key] = entry;
        vocabCount.textContent = String(Object.keys(state.vocab).length);
        if (window.OfflineDict) {
          window.OfflineDict.put(key, data.ai);
        }
        renderAiResult(data.ai, entry.phonetic, data.cached ? 'AI 云端缓存' : 'Gemini AI', clean);
        schedulePushSync();
      } else {
        renderAiError(data?.error === 'missing_api_key' ? '尚未在 Cloudflare 配置 GEMINI_API_KEY 环境变量' : 'AI 解析暂时不可用');
      }
    } catch (_) {
      if (state.wordStack[state.wordStack.length - 1]?.toLowerCase() === key && dictMode === 'ai') {
        renderAiError('当前离线且该词不在离线词库中，请联网后重试');
      }
    }
  }

  function renderAiError(msg) {
    if (!modalAiView) return;
    modalSource.textContent = 'AI 失败';
    modalAiView.innerHTML = '';
    const p = document.createElement('div');
    p.className = 'modal-meanings';
    p.textContent = msg;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ai-fallback-btn';
    btn.textContent = '切换到网易经典模式查看';
    btn.addEventListener('click', toggleDictMode);
    modalAiView.appendChild(p);
    modalAiView.appendChild(btn);
  }

  function appendHighlightedWordSpans(container, text, targetWord) {
    appendEnglishWordSpans(container, text);
    if (!targetWord) return;
    const low = targetWord.toLowerCase();
    for (const sp of container.querySelectorAll('.en-word')) {
      const w = (sp.dataset.word || '').toLowerCase();
      if (w === low || (low.length >= 4 && w.startsWith(low))) {
        sp.classList.add('example-highlight');
      }
    }
  }

  function renderAiResult(ai, phonetic, sourceLabel, targetWord = '') {
    if (!modalAiView) return;
    modalPhonetic.textContent = phonetic || ai.phonetic || '';
    modalSource.textContent = sourceLabel;
    modalAiView.innerHTML = '';

    // 1. 中文释义（放在最上面）
    if (Array.isArray(ai.meanings) && ai.meanings.length > 0) {
      const mWrap = document.createElement('div');
      mWrap.className = 'modal-meanings';
      mWrap.style.marginBottom = '0';
      for (const m of ai.meanings) {
        const line = document.createElement('div');
        appendEnglishWordSpans(line, m);
        mWrap.appendChild(line);
      }
      modalAiView.appendChild(mWrap);
    }

    // 2. 场景解释（标题 + 核心画面 + 分维度要点 + 一句话收尾）
    const sc = ai.scenario;
    if (sc && (sc.intro || (Array.isArray(sc.bullets) && sc.bullets.length > 0) || sc.closing)) {
      const wrap = document.createElement('div');
      const heading = document.createElement('div');
      heading.className = 'ai-bar-title';
      heading.textContent = sc.title || '场景解释';
      wrap.appendChild(heading);

      const card = document.createElement('div');
      card.className = 'ai-scenario-card';

      if (sc.intro) {
        const introDiv = document.createElement('div');
        appendEnglishWordSpans(introDiv, sc.intro);
        card.appendChild(introDiv);
      }

      if (Array.isArray(sc.bullets) && sc.bullets.length > 0) {
        const list = document.createElement('div');
        list.className = 'ai-scenario-bullets';
        for (const b of sc.bullets) {
          if (!b?.label && !b?.desc) continue;
          const row = document.createElement('div');
          row.className = 'ai-bullet-item';
          row.appendChild(document.createTextNode('• '));
          if (b.label) {
            const lbl = document.createElement('span');
            lbl.className = 'ai-bullet-label';
            lbl.textContent = `${b.label}：`;
            row.appendChild(lbl);
          }
          if (b.desc) appendEnglishWordSpans(row, b.desc);
          list.appendChild(row);
        }
        card.appendChild(list);
      }

      if (sc.closing) {
        const closeDiv = document.createElement('div');
        closeDiv.className = 'ai-scenario-closing';
        appendEnglishWordSpans(closeDiv, sc.closing);
        card.appendChild(closeDiv);
      }

      wrap.appendChild(card);
      modalAiView.appendChild(wrap);
    }

    // 3. 场景例句
    if (Array.isArray(ai.examples) && ai.examples.length > 0) {
      const sec = document.createElement('div');
      sec.className = 'ai-section';
      const title = document.createElement('div');
      title.className = 'ai-bar-title';
      title.textContent = '实用例句';
      sec.appendChild(title);
      const card = document.createElement('div');
      card.className = 'ai-card-body';
      for (const ex of ai.examples) {
        if (!ex?.en) continue;
        const wrap = document.createElement('div');
        const enDiv = document.createElement('div');
        enDiv.className = 'example-en';
        enDiv.appendChild(document.createTextNode('• '));
        appendHighlightedWordSpans(enDiv, ex.en, targetWord);
        const zhDiv = document.createElement('div');
        zhDiv.textContent = ex.zh || '';
        wrap.appendChild(enDiv);
        wrap.appendChild(zhDiv);
        card.appendChild(wrap);
      }
      sec.appendChild(card);
      modalAiView.appendChild(sec);
    }

    // 4. 高频搭配
    if (Array.isArray(ai.collocations) && ai.collocations.length > 0) {
      const sec = document.createElement('div');
      sec.className = 'ai-section';
      const title = document.createElement('div');
      title.className = 'ai-bar-title';
      title.textContent = '高频搭配';
      sec.appendChild(title);
      const card = document.createElement('div');
      card.className = 'ai-card-body';
      for (const c of ai.collocations) {
        if (!c?.en) continue;
        const row = document.createElement('div');
        row.className = 'phrase-item';
        const enSpan = document.createElement('span');
        enSpan.className = 'phrase-en';
        appendEnglishWordSpans(enSpan, c.en);
        row.appendChild(enSpan);
        if (c.zh) {
          const zhSpan = document.createElement('span');
          zhSpan.className = 'phrase-zh';
          zhSpan.textContent = c.zh;
          row.appendChild(zhSpan);
        }
        card.appendChild(row);
      }
      sec.appendChild(card);
      modalAiView.appendChild(sec);
    }

    // 5. 词根助记
    if (ai.etymology) {
      const sec = document.createElement('div');
      sec.className = 'ai-section';
      const title = document.createElement('div');
      title.className = 'ai-bar-title';
      title.textContent = '词根助记';
      sec.appendChild(title);
      const card = document.createElement('div');
      card.className = 'ai-card-body ai-etymology';
      appendEnglishWordSpans(card, ai.etymology);
      sec.appendChild(card);
      modalAiView.appendChild(sec);
    }
  }

  async function refreshCachedWord(clean, key) {
    try {
      const resp = await apiFetch(`/api/word?word=${encodeURIComponent(clean)}&refresh=1`, { method: 'GET' });
      const data = await resp.json();
      const target = state.vocab[key];
      if (!target || !data || !data.entry) return;
      if (data.entry.phonetic) target.phonetic = data.entry.phonetic;
      if (Array.isArray(data.entry.meanings) && data.entry.meanings.length > 0) {
        target.meanings = data.entry.meanings;
      }
      target.examples = Array.isArray(data.entry.examples) ? data.entry.examples : (target.examples || []);
      target.phrases = Array.isArray(data.entry.phrases) ? data.entry.phrases : [];
      target.wordForms = Array.isArray(data.entry.wordForms) ? data.entry.wordForms : [];
      target.fullFetched = true;
      target.updatedAt = Date.now();
      schedulePushSync();
      if (
        !wordModal.classList.contains('hidden') &&
        state.wordStack[state.wordStack.length - 1]?.toLowerCase() === key
      ) {
        renderWordResult(target, '有道词典 · 已补全');
      }
    } catch (_) {
      if (
        !wordModal.classList.contains('hidden') &&
        state.wordStack[state.wordStack.length - 1]?.toLowerCase() === key
      ) {
        modalSource.textContent = '本地词库';
      }
    }
  }

  function renderWordResult(entry, sourceLabel) {
    modalPhonetic.textContent = entry.phonetic || '';
    modalSource.textContent = sourceLabel;
    modalMeanings.innerHTML = '';
    for (const m of entry.meanings || ['暂无中文释义']) {
      const line = document.createElement('div');
      appendEnglishWordSpans(line, m);
      modalMeanings.appendChild(line);
    }

    if (modalWordForms) {
      modalWordForms.innerHTML = '';
      for (const wf of entry.wordForms || []) {
        if (!wf?.name || !wf?.value) continue;
        const chip = document.createElement('span');
        chip.className = 'word-form-chip';
        chip.appendChild(document.createTextNode(`${wf.name} `));
        appendEnglishWordSpans(chip, wf.value);
        modalWordForms.appendChild(chip);
      }
    }

    if (modalPhrases) {
      modalPhrases.innerHTML = '';
      const phrases = entry.phrases || [];
      if (phrases.length > 0) {
        const title = document.createElement('div');
        title.className = 'modal-section-title';
        title.textContent = `延伸词组 (${phrases.length})`;
        modalPhrases.appendChild(title);
        for (const p of phrases) {
          if (!p?.en) continue;
          const row = document.createElement('div');
          row.className = 'phrase-item';
          const enSpan = document.createElement('span');
          enSpan.className = 'phrase-en';
          appendEnglishWordSpans(enSpan, p.en);
          row.appendChild(enSpan);
          if (p.zh) {
            const zhSpan = document.createElement('span');
            zhSpan.className = 'phrase-zh';
            zhSpan.textContent = p.zh;
            row.appendChild(zhSpan);
          }
          modalPhrases.appendChild(row);
        }
      }
    }

    modalExamples.innerHTML = '';
    const examples = entry.examples || [];
    if (examples.length > 0) {
      const title = document.createElement('div');
      title.className = 'modal-section-title';
      title.textContent = `双语例句 (${examples.length})`;
      modalExamples.appendChild(title);
      for (const ex of examples) {
        const wrap = document.createElement('div');
        const enDiv = document.createElement('div');
        enDiv.className = 'example-en';
        enDiv.appendChild(document.createTextNode('• '));
        appendEnglishWordSpans(enDiv, ex.en || '');
        const zhDiv = document.createElement('div');
        zhDiv.textContent = ex.zh || '';
        wrap.appendChild(enDiv);
        wrap.appendChild(zhDiv);
        modalExamples.appendChild(wrap);
      }
    }
  }

  function openVocabModal(preserveScroll = false) {
    returnToVocabOnWordClose = false;
    const entries = Object.values(state.vocab).sort(
      (a, b) => (b.createdAt || b.updatedAt || 0) - (a.createdAt || a.updatedAt || 0)
    );
    vocabModalList.innerHTML = '';
    if (entries.length === 0) {
      vocabModalList.innerHTML = '<div class="list-empty">暂无缓存单词。切换「📖 查词」点击英文单词即可自动收录。</div>';
    } else {
      for (const item of entries) {
        const card = document.createElement('div');
        card.className = 'vocab-card';
        const top = document.createElement('div');
        top.className = 'vocab-card-top';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'vocab-card-word';
        btn.textContent = `🔊 ${item.word}`;
        btn.addEventListener('click', () => lookupWord(item.word, false));
        const ph = document.createElement('span');
        ph.className = 'word-phonetic';
        ph.textContent = item.phonetic || '';
        const cnt = document.createElement('span');
        cnt.className = 'word-phonetic';
        cnt.style.marginLeft = 'auto';
        cnt.textContent = `${item.queryCount || 1}次`;
        top.appendChild(btn);
        top.appendChild(ph);
        top.appendChild(cnt);

        const mean = document.createElement('div');
        mean.className = 'vocab-card-meanings';
        mean.textContent = (item.meanings || []).join(' ｜ ');

        card.appendChild(top);
        card.appendChild(mean);
        vocabModalList.appendChild(card);
      }
    }
    openModal(vocabModal);
    vocabModalList.scrollTop = preserveScroll ? savedVocabScrollTop : 0;
  }

  // ---------------- 笔记与文件夹操作 ----------------
  function selectNote(noteId, openMobileEditor = false) {
    state.activeNoteId = noteId;
    state.focusedLineIndex = 0;
    state.isMobileEditing = false;
    renderNoteList();
    renderEditor();
    if (openMobileEditor) {
      appShell.classList.remove('view-list');
      appShell.classList.add('view-editor');
    }
  }

  function createNewNote(initialContent = '') {
    const targetFolder = (state.activeFolderId === 'all' || state.activeFolderId === 'trash')
      ? state.folders[0].id
      : state.activeFolderId;
    const now = Date.now();
    const note = {
      id: genId('note'),
      folderId: targetFolder,
      content: initialContent,
      pinned: false,
      deleted: false,
      createdAt: now,
      updatedAt: now,
    };
    state.notes.unshift(note);
    if (state.activeFolderId === 'trash') state.activeFolderId = 'all';
    state.isMobileEditing = true;
    state.activeNoteId = note.id;
    renderAll(true);
    appShell.classList.remove('view-list');
    appShell.classList.add('view-editor');
    schedulePushSync();
  }

  function createFolder() {
    const name = window.prompt('请输入新文件夹名称：');
    if (!name || !name.trim()) return;
    const folder = { id: genId('dir'), name: name.trim(), updatedAt: Date.now() };
    state.folders.push(folder);
    state.activeFolderId = folder.id;
    renderAll(false);
    schedulePushSync();
  }

  function deleteFolder(folderId) {
    if (state.folders.length <= 1) return;
    const f = state.folders.find((x) => x.id === folderId);
    if (!f || !window.confirm(`删除文件夹「${f.name}」？（里面的备忘录会移入默认文件夹，不会丢失）`)) return;
    const fallbackId = state.folders.find((x) => x.id !== folderId).id;
    for (const n of state.notes) {
      if (n.folderId === folderId) {
        n.folderId = fallbackId;
        n.updatedAt = Date.now();
      }
    }
    state.folders = state.folders.filter((x) => x.id !== folderId);
    if (state.activeFolderId === folderId) state.activeFolderId = 'all';
    renderAll(false);
    schedulePushSync();
  }

  function togglePinActiveNote() {
    const note = getActiveNote();
    if (!note || note.deleted) return;
    note.pinned = !note.pinned;
    note.updatedAt = Date.now();
    renderNoteList();
    renderEditor();
    schedulePushSync();
  }

  function deleteActiveNote() {
    const note = getActiveNote();
    if (!note) return;
    if (confirmDeleteModal) {
      if (note.deleted) {
        confirmDeleteTitle.textContent = '确定要彻底删除这条备忘录吗？';
        confirmDeleteDesc.textContent = '彻底删除后将无法恢复。';
        confirmDeleteBtn.textContent = '永久删除';
      } else {
        confirmDeleteTitle.textContent = '确定要删除这条备忘录吗？';
        confirmDeleteDesc.textContent = '删除后会移入「最近删除」，可随时恢复。';
        confirmDeleteBtn.textContent = '确认删除';
      }
      openModal(confirmDeleteModal);
      return;
    }
    if (!window.confirm(note.deleted ? '彻底删除后将无法恢复，确认永久删除？' : '确定要删除这条备忘录吗？')) return;
    performDeleteActiveNote();
  }

  function performDeleteActiveNote() {
    const note = getActiveNote();
    if (!note) return;
    closeAllModals();
    if (note.deleted) {
      state.notes = state.notes.filter((n) => n.id !== note.id);
    } else {
      note.deleted = true;
      note.pinned = false;
      note.updatedAt = Date.now();
    }
    const nextList = getFilteredNotes();
    state.activeNoteId = nextList[0]?.id || null;
    appShell.classList.remove('view-editor');
    appShell.classList.add('view-list');
    renderAll(false);
    schedulePushSync();
  }

  function restoreActiveNote() {
    const note = getActiveNote();
    if (!note || !note.deleted) return;
    note.deleted = false;
    note.updatedAt = Date.now();
    state.activeFolderId = note.folderId || 'all';
    renderAll(false);
    schedulePushSync();
  }

  // ---------------- 导入（拖入 / 选择）与导出（单条 / 全部 ZIP） ----------------
  async function importFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => /\.(txt|md)$/i.test(f.name) || f.type.startsWith('text/'));
    if (files.length === 0) return;

    const targetFolder = (state.activeFolderId === 'all' || state.activeFolderId === 'trash')
      ? state.folders[0].id
      : state.activeFolderId;

    let lastId = null;
    for (const file of files) {
      const raw = await file.text();
      const baseTitle = file.name.replace(/\.[^.]+$/, '');
      const trimmed = raw.trim();
      const content = trimmed.startsWith(baseTitle) ? raw : `${baseTitle}\n${raw}`;
      const now = Date.now();
      const note = {
        id: genId('note'),
        folderId: targetFolder,
        content,
        pinned: false,
        deleted: false,
        createdAt: now,
        updatedAt: now,
      };
      state.notes.unshift(note);
      lastId = note.id;
    }

    if (state.activeFolderId === 'trash') state.activeFolderId = targetFolder;
    if (lastId) state.activeNoteId = lastId;
    renderAll(false);
    schedulePushSync();
  }

  function exportSingleNote() {
    const note = getActiveNote();
    if (!note) return;
    const { title } = extractTitleAndPreview(note.content);
    const safeName = title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 60) || '备忘录';
    const blob = new Blob([note.content], { type: 'text/plain;charset=utf-8' });
    triggerDownload(blob, `${safeName}.txt`);
  }

  function exportAllAsZip() {
    const activeNotes = state.notes.filter((n) => !n.deleted);
    if (activeNotes.length === 0) return;

    const folderMap = new Map(state.folders.map((f) => [f.id, f.name]));
    const entries = [];
    const usedNames = new Set();

    for (const note of activeNotes) {
      const folderName = (folderMap.get(note.folderId) || '备忘录').replace(/[\\/:*?"<>|]/g, '_');
      const { title } = extractTitleAndPreview(note.content);
      const base = (title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 50) || '未命名');
      let path = `${folderName}/${base}.txt`;
      let seq = 2;
      while (usedNames.has(path)) {
        path = `${folderName}/${base}_${seq++}.txt`;
      }
      usedNames.add(path);
      entries.push({ path, data: new TextEncoder().encode(note.content) });
    }

    const zipBlob = buildStoredZip(entries);
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    triggerDownload(zipBlob, `云端备忘录导出_${stamp}.zip`);
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // 纯前端零依赖 ZIP 打包（UTF-8 文件名 + Store 模式，完美兼容 Windows / Mac 访达）
  function buildStoredZip(files) {
    const crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      crcTable[i] = c >>> 0;
    }
    const crc32 = (bytes) => {
      let c = 0xffffffff;
      for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
      return (c ^ 0xffffffff) >>> 0;
    };

    const localParts = [];
    const centralParts = [];
    let offset = 0;
    const enc = new TextEncoder();

    for (const f of files) {
      const nameBytes = enc.encode(f.path);
      const data = f.data;
      const crc = crc32(data);

      const lh = new ArrayBuffer(30);
      const lv = new DataView(lh);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8
      lv.setUint16(8, 0, true);      // Store
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      localParts.push(new Uint8Array(lh), nameBytes, data);

      const ch = new ArrayBuffer(46);
      const cv = new DataView(ch);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      centralParts.push(new Uint8Array(ch), nameBytes);

      offset += 30 + nameBytes.length + data.length;
    }

    const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);

    return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], { type: 'application/zip' });
  }

  // ---------------- 主题、字号、移动端侧栏 ----------------
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
  }

  function applyFontSize(idx) {
    state.fontIndex = idx % state.fontSizes.length;
    const size = state.fontSizes[state.fontIndex];
    document.documentElement.style.setProperty('--editor-font-size', `${size}px`);
    localStorage.setItem(FONT_KEY, String(state.fontIndex));
  }

  function applyDesktopLayout(layout) {
    const valid = ['3col', '2col', '1col'].includes(layout) ? layout : '3col';
    state.desktopLayout = valid;
    appShell.classList.remove('layout-2col', 'layout-1col');
    if (valid === '2col') appShell.classList.add('layout-2col');
    else if (valid === '1col') appShell.classList.add('layout-1col');

    if (toggleFoldersBtn) {
      toggleFoldersBtn.classList.toggle('active', valid === '2col');
      toggleFoldersBtn.title = valid === '2col' ? '显示左侧文件夹栏' : '隐藏左侧文件夹栏（保留列表）';
    }
    if (toggleFocusBtn) {
      toggleFocusBtn.classList.toggle('active', valid === '1col');
      toggleFocusBtn.title = valid === '1col' ? '恢复三栏显示' : '隐藏左侧两栏（专注全屏编辑）';
    }
    localStorage.setItem(LAYOUT_KEY, valid);
  }

  function openMobileSidebar() {
    appShell.classList.add('sidebar-open');
    sidebarBackdrop.classList.remove('hidden');
  }

  function closeMobileSidebar() {
    appShell.classList.remove('sidebar-open');
    sidebarBackdrop.classList.add('hidden');
  }

  function renderAll(focusEditor = false) {
    renderFolders();
    const list = getFilteredNotes();
    if (!list.some((n) => n.id === state.activeNoteId)) {
      state.activeNoteId = list[0]?.id || null;
    }
    renderNoteList();
    renderEditor(focusEditor ? 0 : null, true);
  }

  // ---------------- 事件绑定 ----------------
  authSubmitBtn.addEventListener('click', submitAuth);
  authPasswordInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitAuth();
  });

  openSidebarMobileBtn.addEventListener('click', openMobileSidebar);
  closeSidebarMobileBtn.addEventListener('click', closeMobileSidebar);
  sidebarBackdrop.addEventListener('click', closeMobileSidebar);

  backToListBtn.addEventListener('click', () => {
    appShell.classList.remove('view-editor');
    appShell.classList.add('view-list');
  });

  if (toggleFoldersBtn) {
    toggleFoldersBtn.addEventListener('click', () => {
      applyDesktopLayout(state.desktopLayout === '2col' ? '3col' : '2col');
    });
  }
  if (toggleFocusBtn) {
    toggleFocusBtn.addEventListener('click', () => {
      applyDesktopLayout(state.desktopLayout === '1col' ? '3col' : '1col');
    });
  }

  newFolderBtn.addEventListener('click', createFolder);
  newNoteBtn.addEventListener('click', () => createNewNote(''));
  importFilesBtn.addEventListener('click', () => importFileInput.click());
  importFileInput.addEventListener('change', (e) => {
    importFiles(e.target.files);
    importFileInput.value = '';
  });

  searchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderNoteList();
  });

  if (mobileEditBtn) {
    mobileEditBtn.addEventListener('click', () => {
      state.isMobileEditing = true;
      renderEditor(state.focusedLineIndex, true);
    });
  }

  toggleTodoBtn.addEventListener('click', toggleCurrentLineTodo);
  mobileTodoBtn.addEventListener('click', toggleCurrentLineTodo);
  clearDoneBtn.addEventListener('click', clearCompletedTodos);
  pinNoteBtn.addEventListener('click', togglePinActiveNote);
  exportNoteBtn.addEventListener('click', exportSingleNote);
  exportAllBtn.addEventListener('click', exportAllAsZip);
  deleteNoteBtn.addEventListener('click', deleteActiveNote);
  restoreNoteBtn.addEventListener('click', restoreActiveNote);

  mobileDoneBtn.addEventListener('click', () => {
    if (document.activeElement) document.activeElement.blur();
    state.isMobileEditing = false;
    renderEditor();
  });

  fontSizeBtn.addEventListener('click', () => applyFontSize(state.fontIndex + 1));
  themeToggleBtn.addEventListener('click', () => {
    const curr = document.documentElement.getAttribute('data-theme') || 'dark';
    applyTheme(curr === 'dark' ? 'light' : 'dark');
  });

  vocabBookBtn.addEventListener('click', () => openVocabModal(false));
  mobileVocabBtn.addEventListener('click', () => openVocabModal(false));

  // 手机阅读态：单击英文单词直接查词；单击中文/空白处立刻进入键盘编辑
  lookupReader.addEventListener('click', (e) => {
    if (e.target.closest('.todo-circle')) return;
    const wordEl = e.target.closest('.en-word');
    if (wordEl && wordEl.dataset.word) {
      lookupWord(wordEl.dataset.word, false);
      return;
    }
    const note = getActiveNote();
    if (!note || note.deleted) return;
    const row = e.target.closest('.lookup-line');
    const lineIdx = row ? Number(row.dataset.index || 0) : 0;
    state.isMobileEditing = true;
    renderEditor(lineIdx, true);
  });

  window.addEventListener('resize', () => {
    renderEditor();
  });

  // 弹窗内点击任意英文单词 → 递归查词！
  wordModal.addEventListener('click', (e) => {
    const wordEl = e.target.closest('.en-word');
    if (wordEl && wordEl.dataset.word) {
      lookupWord(wordEl.dataset.word, true);
    }
  });

  wordBackBtn.addEventListener('click', () => {
    if (state.wordStack.length <= 1) return;
    state.wordStack.pop();
    const prevWord = state.wordStack[state.wordStack.length - 1];
    lookupWord(prevWord, true);
  });

  wordSpeakBtn.addEventListener('click', () => {
    const top = state.wordStack[state.wordStack.length - 1];
    if (top) speakEnglishWord(top);
  });

  modalBackdrop.addEventListener('click', () => {
    if (!wordModal.classList.contains('hidden')) {
      closeWordModal();
    } else {
      closeAllModals();
    }
  });
  if (dictModeBtn) dictModeBtn.addEventListener('click', toggleDictMode);
  if (modalDictModeBtn) modalDictModeBtn.addEventListener('click', toggleDictMode);
  if (cancelDeleteBtn) cancelDeleteBtn.addEventListener('click', closeAllModals);
  if (confirmDeleteBtn) confirmDeleteBtn.addEventListener('click', performDeleteActiveNote);
  closeWordModalBtn.addEventListener('click', closeWordModal);
  closeVocabModalBtn.addEventListener('click', closeAllModals);

  // 拖拽多个 .txt / .md 批量导入
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => {
    if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) {
      dragDepth += 1;
      dropOverlay.classList.remove('hidden');
    }
  });
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dropOverlay.classList.add('hidden');
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    dropOverlay.classList.add('hidden');
    if (e.dataTransfer?.files?.length) {
      importFiles(e.dataTransfer.files);
    }
  });

  // 网络恢复 & 切回前台自动同步
  window.addEventListener('online', () => pushToServer());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') pullFromServer(false);
  });

  // ---------------- 启动初始化 ----------------
  applyTheme(localStorage.getItem(THEME_KEY) || 'dark');
  applyFontSize(Number(localStorage.getItem(FONT_KEY) || 1));
  applyDesktopLayout(localStorage.getItem(LAYOUT_KEY) || '3col');
  applyDictMode(dictMode);
  loadLocalState();
  renderAll(false);
  pullFromServer(true);
  if (window.OfflineDict) {
    window.OfflineDict.syncBundleIfNeeded((stage, done, total) => {
      if (stage === 'downloading') {
        setSyncUI('syncing', `后台下载离线词典 (${total} 词)...`);
      } else if (stage === 'importing') {
        const pct = total ? Math.round((done / total) * 100) : 0;
        setSyncUI('syncing', `正在写入离线词典 ${pct}%...`);
      } else if (stage === 'done') {
        setSyncUI('synced', `离线词典已就绪 (${total} 词)`);
      }
    });
  }
  setInterval(() => {
    if (document.visibilityState === 'visible') pullFromServer(false);
  }, 8000);

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
})();
