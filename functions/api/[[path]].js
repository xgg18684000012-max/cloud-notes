// Cloudflare Pages Functions: /api/auth, /api/sync, /api/word

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function checkAuth(request, env) {
  const requiredPwd = (env.ACCESS_PASSWORD || '').trim();
  if (!requiredPwd) return true;
  const token = (request.headers.get('X-Auth-Token') || '').trim();
  return token === requiredPwd;
}

async function ensureSchema(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS folders (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, updated_at INTEGER NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY, folder_id TEXT NOT NULL, content TEXT NOT NULL,
      pinned INTEGER NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS vocab (
      word_key TEXT PRIMARY KEY, word TEXT NOT NULL, phonetic TEXT NOT NULL DEFAULT '',
      meanings_json TEXT NOT NULL DEFAULT '[]', examples_json TEXT NOT NULL DEFAULT '[]',
      phrases_json TEXT NOT NULL DEFAULT '[]', word_forms_json TEXT NOT NULL DEFAULT '[]',
      full_fetched INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0,
      query_count INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL
    )`),
  ]);

  const migrations = [
    "ALTER TABLE vocab ADD COLUMN phrases_json TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE vocab ADD COLUMN word_forms_json TEXT NOT NULL DEFAULT '[]'",
    'ALTER TABLE vocab ADD COLUMN full_fetched INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE vocab ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0',
  ];
  for (const sql of migrations) {
    try {
      await db.prepare(sql).run();
    } catch (_) {}
  }
}

async function readAllFromDB(db) {
  const [foldersRes, notesRes, vocabRes] = await Promise.all([
    db.prepare('SELECT id, name, updated_at FROM folders').all(),
    db.prepare('SELECT id, folder_id, content, pinned, deleted, created_at, updated_at FROM notes').all(),
    db.prepare('SELECT word_key, word, phonetic, meanings_json, examples_json, phrases_json, word_forms_json, full_fetched, created_at, query_count, updated_at FROM vocab').all(),
  ]);

  const folders = (foldersRes.results || []).map((r) => ({
    id: r.id,
    name: r.name,
    updatedAt: r.updated_at,
  }));

  const notes = (notesRes.results || []).map((r) => ({
    id: r.id,
    folderId: r.folder_id,
    content: r.content,
    pinned: Boolean(r.pinned),
    deleted: Boolean(r.deleted),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  const vocab = {};
  for (const r of vocabRes.results || []) {
    vocab[r.word_key] = {
      word: r.word,
      phonetic: r.phonetic || '',
      meanings: safeJsonParse(r.meanings_json, []),
      examples: safeJsonParse(r.examples_json, []),
      phrases: safeJsonParse(r.phrases_json, []),
      wordForms: safeJsonParse(r.word_forms_json, []),
      fullFetched: Boolean(r.full_fetched),
      createdAt: r.created_at || r.updated_at,
      queryCount: r.query_count || 1,
      updatedAt: r.updated_at,
    };
  }

  return { folders, notes, vocab };
}

function safeJsonParse(str, fallback) {
  try {
    return JSON.parse(str);
  } catch (_) {
    return fallback;
  }
}

async function fetchYoudao(word) {
  const url = `https://dict.youdao.com/jsonapi?q=${encodeURIComponent(word)}`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
  });
  const data = await resp.json();

  let phonetic = '';
  const meanings = [];
  const examples = [];
  const phrases = [];
  const wordForms = [];

  const ecWord = data?.ec?.word?.[0];
  if (ecWord) {
    if (ecWord.usphone) phonetic = `/${ecWord.usphone}/`;
    else if (ecWord.ukphone) phonetic = `/${ecWord.ukphone}/`;
    for (const tr of ecWord.trs || []) {
      const txt = tr?.tr?.[0]?.l?.i?.[0];
      if (txt) meanings.push(txt);
    }
    for (const item of ecWord.wfs || []) {
      const wf = item?.wf;
      if (wf?.name && wf?.value) {
        wordForms.push({ name: String(wf.name).trim(), value: String(wf.value).trim() });
      }
    }
  }

  if (meanings.length === 0) {
    const webTrans = data?.web_trans?.['web-translation']?.[0]?.trans;
    for (const t of webTrans || []) {
      if (t?.value) meanings.push(t.value);
    }
  }

  const phrsList = data?.phrs?.phrs || [];
  for (const item of phrsList) {
    const phr = item?.phr;
    if (!phr) continue;
    const rawHead = phr?.headword?.l?.i;
    const en = (Array.isArray(rawHead) ? rawHead.join(' ') : String(rawHead || ''))
      .replace(/<[^>]+>/g, '')
      .trim();
    const trParts = [];
    for (const t of phr?.trs || []) {
      const rawTr = t?.tr?.l?.i;
      const zhTxt = (Array.isArray(rawTr) ? rawTr.join(' ') : String(rawTr || ''))
        .replace(/<[^>]+>/g, '')
        .trim();
      if (zhTxt) trParts.push(zhTxt);
    }
    if (en) {
      phrases.push({ en, zh: trParts.join('；') });
    }
  }

  const blng = data?.blng_sents_part?.['sentence-pair'] || [];
  for (const pair of blng) {
    const en = String(pair?.sentence || '').replace(/<[^>]+>/g, '').trim();
    const zh = String(pair?.['sentence-translation'] || '').replace(/<[^>]+>/g, '').trim();
    if (en) examples.push({ en, zh });
  }

  return {
    word,
    phonetic,
    meanings: meanings.length > 0 ? meanings : ['暂无中文释义'],
    examples,
    phrases,
    wordForms,
    fullFetched: true,
  };
}

export async function onRequest(context) {
  const { request, env, params } = context;
  const subPath = Array.isArray(params.path) ? params.path.join('/') : (params.path || '');

  // 1. 口令登录校验
  if (subPath === 'auth' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const requiredPwd = (env.ACCESS_PASSWORD || '').trim();
    if (!requiredPwd || body.password === requiredPwd) {
      return jsonResponse({ ok: true, token: requiredPwd });
    }
    return jsonResponse({ error: 'invalid_password' }, 401);
  }

  if (!checkAuth(request, env)) {
    return jsonResponse({ error: 'unauthorized' }, 401);
  }

  const db = env.DB;
  if (db) {
    await ensureSchema(db);
  }

  // 2. 查词代理（优先读 D1 云端词库，未命中或旧词未补全时查网易有道并自动缓存）
  if (subPath === 'word' && request.method === 'GET') {
    const url = new URL(request.url);
    const word = (url.searchParams.get('word') || '').trim();
    const forceRefresh = url.searchParams.get('refresh') === '1';
    if (!word) return jsonResponse({ error: 'empty_word' }, 400);
    const key = word.toLowerCase();

    let hit = null;
    if (db) {
      hit = await db.prepare('SELECT * FROM vocab WHERE word_key = ?').bind(key).first();
      if (hit && !forceRefresh && hit.full_fetched) {
        const nextCount = (hit.query_count || 1) + 1;
        await db.prepare('UPDATE vocab SET query_count = ?, updated_at = ? WHERE word_key = ?')
          .bind(nextCount, Date.now(), key).run();
        return jsonResponse({
          cached: true,
          entry: {
            word: hit.word,
            phonetic: hit.phonetic,
            meanings: safeJsonParse(hit.meanings_json, []),
            examples: safeJsonParse(hit.examples_json, []),
            phrases: safeJsonParse(hit.phrases_json, []),
            wordForms: safeJsonParse(hit.word_forms_json, []),
            fullFetched: true,
            createdAt: hit.created_at || hit.updated_at,
            queryCount: nextCount,
          },
        });
      }
    }

    const entry = await fetchYoudao(word);
    const now = Date.now();
    const nextCount = hit ? (forceRefresh ? (hit.query_count || 1) : (hit.query_count || 1) + 1) : 1;
    const createdAt = hit ? (hit.created_at || hit.updated_at || now) : now;
    if (db) {
      await db.prepare(
        `INSERT INTO vocab (word_key, word, phonetic, meanings_json, examples_json, phrases_json, word_forms_json, full_fetched, created_at, query_count, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
         ON CONFLICT(word_key) DO UPDATE SET
           phonetic=excluded.phonetic,
           meanings_json=excluded.meanings_json,
           examples_json=excluded.examples_json,
           phrases_json=excluded.phrases_json,
           word_forms_json=excluded.word_forms_json,
           full_fetched=1,
           created_at=CASE WHEN vocab.created_at > 0 THEN vocab.created_at ELSE excluded.created_at END,
           query_count=MAX(vocab.query_count, excluded.query_count),
           updated_at=excluded.updated_at`
      ).bind(
        key,
        entry.word,
        entry.phonetic,
        JSON.stringify(entry.meanings),
        JSON.stringify(entry.examples),
        JSON.stringify(entry.phrases),
        JSON.stringify(entry.wordForms),
        createdAt,
        nextCount,
        now
      ).run();
    }
    return jsonResponse({
      cached: false,
      refreshed: Boolean(hit),
      entry: { ...entry, createdAt, queryCount: nextCount },
    });
  }

  // 3. 备忘录双向同步
  if (subPath === 'sync') {
    if (!db) {
      return jsonResponse({ folders: [], notes: [], vocab: {}, warning: 'DB_NOT_BOUND' });
    }

    if (request.method === 'GET') {
      const all = await readAllFromDB(db);
      return jsonResponse(all);
    }

    if (request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const stmts = [];

      for (const f of body.folders || []) {
        if (!f?.id || !f?.name) continue;
        stmts.push(
          db.prepare(
            `INSERT INTO folders (id, name, updated_at) VALUES (?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET name=excluded.name, updated_at=excluded.updated_at
             WHERE excluded.updated_at >= folders.updated_at`
          ).bind(f.id, f.name, Number(f.updatedAt || Date.now()))
        );
      }

      for (const n of body.notes || []) {
        if (!n?.id) continue;
        stmts.push(
          db.prepare(
            `INSERT INTO notes (id, folder_id, content, pinned, deleted, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               folder_id=excluded.folder_id,
               content=excluded.content,
               pinned=excluded.pinned,
               deleted=excluded.deleted,
               updated_at=excluded.updated_at
             WHERE excluded.updated_at >= notes.updated_at`
          ).bind(
            n.id,
            n.folderId || 'default',
            String(n.content || ''),
            n.pinned ? 1 : 0,
            n.deleted ? 1 : 0,
            Number(n.createdAt || Date.now()),
            Number(n.updatedAt || Date.now())
          )
        );
      }

      if (body.vocab && typeof body.vocab === 'object') {
        for (const [k, v] of Object.entries(body.vocab)) {
          if (!v?.word) continue;
          const isFull = v.fullFetched ? 1 : 0;
          const created = Number(v.createdAt || v.updatedAt || Date.now());
          stmts.push(
            db.prepare(
              `INSERT INTO vocab (word_key, word, phonetic, meanings_json, examples_json, phrases_json, word_forms_json, full_fetched, created_at, query_count, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(word_key) DO UPDATE SET
                 phonetic=CASE WHEN excluded.full_fetched = 1 THEN excluded.phonetic ELSE vocab.phonetic END,
                 meanings_json=CASE WHEN excluded.full_fetched = 1 THEN excluded.meanings_json ELSE vocab.meanings_json END,
                 examples_json=CASE WHEN excluded.full_fetched = 1 THEN excluded.examples_json ELSE vocab.examples_json END,
                 phrases_json=CASE WHEN excluded.full_fetched = 1 THEN excluded.phrases_json ELSE vocab.phrases_json END,
                 word_forms_json=CASE WHEN excluded.full_fetched = 1 THEN excluded.word_forms_json ELSE vocab.word_forms_json END,
                 full_fetched=MAX(vocab.full_fetched, excluded.full_fetched),
                 created_at=CASE WHEN vocab.created_at > 0 THEN vocab.created_at ELSE excluded.created_at END,
                 query_count=MAX(vocab.query_count, excluded.query_count),
                 updated_at=MAX(vocab.updated_at, excluded.updated_at)`
            ).bind(
              k.toLowerCase(),
              v.word,
              v.phonetic || '',
              JSON.stringify(v.meanings || []),
              JSON.stringify(v.examples || []),
              JSON.stringify(v.phrases || []),
              JSON.stringify(v.wordForms || []),
              isFull,
              created,
              Number(v.queryCount || 1),
              Number(v.updatedAt || Date.now())
            )
          );
        }
      }

      if (stmts.length > 0) {
        await db.batch(stmts);
      }

      const all = await readAllFromDB(db);
      return jsonResponse(all);
    }
  }

  return jsonResponse({ error: 'not_found' }, 404);
}
