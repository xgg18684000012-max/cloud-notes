// IndexedDB 离线词典存储模块（与 localStorage 隔离，支持数万词 0 延迟离线查询）
(function () {
  const DB_NAME = 'CloudNotesOfflineDict';
  const DB_VERSION = 1;
  const STORE_DICT = 'dict';
  const STORE_META = 'meta';

  let dbPromise = null;
  let syncRunning = false;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('indexedDB not supported'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_DICT)) {
          db.createObjectStore(STORE_DICT, { keyPath: 'word' });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  async function getMeta(key) {
    try {
      const db = await openDB();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_META, 'readonly');
        const req = tx.objectStore(STORE_META).get(key);
        req.onsuccess = () => resolve(req.result ? req.result.value : null);
        req.onerror = () => resolve(null);
      });
    } catch (_) {
      return null;
    }
  }

  async function setMeta(key, value) {
    try {
      const db = await openDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_META, 'readwrite');
        tx.objectStore(STORE_META).put({ key, value });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (_) {}
  }

  async function getWord(word) {
    const key = String(word || '').trim().toLowerCase();
    if (!key) return null;
    try {
      const db = await openDB();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_DICT, 'readonly');
        const req = tx.objectStore(STORE_DICT).get(key);
        req.onsuccess = () => resolve(req.result ? req.result.data : null);
        req.onerror = () => resolve(null);
      });
    } catch (_) {
      return null;
    }
  }

  async function putWord(word, aiData) {
    const key = String(word || '').trim().toLowerCase();
    if (!key || !aiData || typeof aiData !== 'object') return;
    try {
      const db = await openDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_DICT, 'readwrite');
        tx.objectStore(STORE_DICT).put({ word: key, data: aiData });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (_) {}
  }

  async function bulkPut(entries, onProgress) {
    const db = await openDB();
    const CHUNK = 800;
    const total = entries.length;
    for (let i = 0; i < total; i += CHUNK) {
      const slice = entries.slice(i, i + CHUNK);
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_DICT, 'readwrite');
        const store = tx.objectStore(STORE_DICT);
        for (const [word, data] of slice) {
          store.put({ word: word.toLowerCase(), data });
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      if (typeof onProgress === 'function') {
        onProgress(Math.min(i + slice.length, total), total);
      }
      // 让出主线程一帧，避免批量写入阻塞用户打字
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  async function syncBundleIfNeeded(onStatus) {
    if (syncRunning) return;
    syncRunning = true;
    try {
      const verResp = await fetch('/dict_version.json', { cache: 'no-cache' });
      if (!verResp.ok) return;
      const verInfo = await verResp.json().catch(() => null);
      if (!verInfo || !verInfo.version || !verInfo.count) return;

      const localVer = await getMeta('dict_version');
      const localCount = await getMeta('dict_count');
      if (localVer === verInfo.version && Number(localCount || 0) >= Number(verInfo.count)) {
        return;
      }

      if (typeof onStatus === 'function') {
        onStatus('downloading', 0, verInfo.count);
      }

      const bundleResp = await fetch(`/dict_bundle.json?v=${encodeURIComponent(verInfo.version)}`, {
        cache: 'no-cache',
      });
      if (!bundleResp.ok) return;
      const bundle = await bundleResp.json().catch(() => null);
      if (!bundle || typeof bundle !== 'object') return;

      const entries = Object.entries(bundle);
      if (entries.length === 0) return;

      await bulkPut(entries, (done, total) => {
        if (typeof onStatus === 'function') {
          onStatus('importing', done, total);
        }
      });

      await setMeta('dict_version', verInfo.version);
      await setMeta('dict_count', entries.length);

      if (typeof onStatus === 'function') {
        onStatus('done', entries.length, entries.length);
      }
    } catch (_) {
      // 离线或尚未生成 dict_bundle.json 时静默跳过
    } finally {
      syncRunning = false;
    }
  }

  window.OfflineDict = {
    get: getWord,
    put: putWord,
    getMeta,
    syncBundleIfNeeded,
  };
})();
