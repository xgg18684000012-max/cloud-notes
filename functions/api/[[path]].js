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

let schemaEnsured = false;

async function ensureSchema(db) {
  if (schemaEnsured) return;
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
      ai_json TEXT NOT NULL DEFAULT '',
      full_fetched INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0,
      query_count INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL
    )`),
  ]);

  const migrations = [
    "ALTER TABLE vocab ADD COLUMN phrases_json TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE vocab ADD COLUMN word_forms_json TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE vocab ADD COLUMN ai_json TEXT NOT NULL DEFAULT ''",
    'ALTER TABLE vocab ADD COLUMN full_fetched INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE vocab ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0',
  ];
  for (const sql of migrations) {
    try {
      await db.prepare(sql).run();
    } catch (_) {}
  }
  schemaEnsured = true;
}

async function readAllFromDB(db) {
  const [foldersRes, notesRes, vocabRes] = await Promise.all([
    db.prepare('SELECT id, name, updated_at FROM folders').all(),
    db.prepare('SELECT id, folder_id, content, pinned, deleted, created_at, updated_at FROM notes').all(),
    db.prepare("SELECT word_key, word, phonetic, meanings_json, CASE WHEN ai_json != '' THEN 1 ELSE 0 END AS has_ai, full_fetched, created_at, query_count, updated_at FROM vocab").all(),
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
      hasAi: Boolean(r.has_ai),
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

async function fetchGeminiWord(word, apiKey) {
  const prompt = [
    `你是专业的英语词汇学习专家。请为英文单词 "${word}" 生成中文深度解析，严格按以下 5 个板块输出（简洁精炼、层次分明，不要考纲标签）：`,
    '1. phonetic: 常见美式或英式音标（如 "/kəˈlæps/"）。',
    '2. meanings: 1-4条最高频的词性+中文释义（如 "v. 坍塌；崩溃；晕倒"），放最前面，舍弃冷门僻义。',
    '3. scenario（场景解释，重点板块，模仿有道AI词典的层次感）:',
    '   - title: 简短吸睛的小标题（6-12字，如“一个词，两种‘塌’”）。',
    '   - intro: 1-2句大白话点出这个词最核心的画面与底层逻辑。',
    '   - bullets: 2-4条分维度具体使用场景，每条包含 label（2-5字小标签，如“物理塌”“抽象垮”“人垮掉”）和 desc（15-35字说明适用对象与强调重点）。',
    '   - closing: 1句点睛收尾，自然点出它和最常见近义词的程度/语气差异（如“它比 fall 更彻底……”）；若无明显近义词对比，则总结一句最核心的使用提醒。',
    '4. examples: 2-3句自然地道的日常/职场/外刊双语例句（{en, zh}），覆盖不同常用义项。',
    '5. collocations: 3-5个最常用、地道的固定搭配或短语（{en, zh}），中文简洁。',
    '6. etymology: 1-2句精炼的词根词缀拆解或记忆法（35-70字），不长篇编故事。',
  ].join('\n');

  const payload = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.35,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          phonetic: { type: 'STRING' },
          meanings: { type: 'ARRAY', items: { type: 'STRING' } },
          scenario: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
              intro: { type: 'STRING' },
              bullets: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    label: { type: 'STRING' },
                    desc: { type: 'STRING' },
                  },
                  required: ['label', 'desc'],
                },
              },
              closing: { type: 'STRING' },
            },
            required: ['title', 'intro', 'bullets', 'closing'],
          },
          examples: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: { en: { type: 'STRING' }, zh: { type: 'STRING' } },
              required: ['en', 'zh'],
            },
          },
          collocations: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: { en: { type: 'STRING' }, zh: { type: 'STRING' } },
              required: ['en', 'zh'],
            },
          },
          etymology: { type: 'STRING' },
        },
        required: ['phonetic', 'meanings', 'scenario', 'examples', 'collocations', 'etymology'],
      },
    },
  };

  const candidates = [
    {
      url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    },
    {
      url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    },
    {
      url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    },
    {
      url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    },
    {
      url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    },
  ];

  let lastErr = 'Gemini API request failed';
  for (const ep of candidates) {
    try {
      const resp = await fetch(ep.url, {
        method: 'POST',
        headers: ep.headers,
        body: JSON.stringify(payload),
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        lastErr = `HTTP ${resp.status}: ${errText.slice(0, 180)}`;
        continue;
      }
      const data = await resp.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const textPart = parts.find((p) => p?.text && !p?.thought) || parts.find((p) => p?.text);
      const rawText = textPart?.text || '';
      const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned);
      const sc = parsed.scenario || {};
      return {
        version: 2,
        phonetic: String(parsed.phonetic || '').trim(),
        meanings: Array.isArray(parsed.meanings) ? parsed.meanings.slice(0, 4) : [],
        scenario: {
          title: String(sc.title || '场景解释').trim(),
          intro: String(sc.intro || '').trim(),
          bullets: Array.isArray(sc.bullets) ? sc.bullets.slice(0, 4) : [],
          closing: String(sc.closing || '').trim(),
        },
        examples: Array.isArray(parsed.examples) ? parsed.examples.slice(0, 3) : [],
        collocations: Array.isArray(parsed.collocations) ? parsed.collocations.slice(0, 5) : [],
        etymology: String(parsed.etymology || '').trim(),
      };
    } catch (e) {
      lastErr = String(e?.message || e);
    }
  }
  throw new Error(lastErr);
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

  // 2.5 AI 查词接口（Gemini 结构化 7 板块解析，自动缓存到 D1）
  if (subPath === 'word-ai' && request.method === 'GET') {
    const url = new URL(request.url);
    const word = (url.searchParams.get('word') || '').trim();
    const forceRefresh = url.searchParams.get('refresh') === '1';
    if (!word) return jsonResponse({ error: 'empty_word' }, 400);
    const key = word.toLowerCase();

    let hit = null;
    if (db) {
      hit = await db.prepare('SELECT * FROM vocab WHERE word_key = ?').bind(key).first();
      if (hit && hit.ai_json && !forceRefresh) {
        const ai = safeJsonParse(hit.ai_json, null);
        if (ai && ai.version === 2) {
          return jsonResponse({
            cached: true,
            ai,
            phonetic: hit.phonetic || ai.phonetic || '',
          });
        }
      }
    }

    const apiKey = (env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      return jsonResponse({ error: 'missing_api_key' }, 500);
    }

    try {
      const ai = await fetchGeminiWord(word, apiKey);
      const now = Date.now();
      const createdAt = hit ? (hit.created_at || hit.updated_at || now) : now;
      const nextCount = hit ? (hit.query_count || 1) : 1;
      if (db) {
        await db.prepare(
          `INSERT INTO vocab (word_key, word, phonetic, meanings_json, examples_json, phrases_json, word_forms_json, ai_json, full_fetched, created_at, query_count, updated_at)
           VALUES (?, ?, ?, ?, ?, '[]', '[]', ?, 0, ?, ?, ?)
           ON CONFLICT(word_key) DO UPDATE SET
             phonetic=CASE WHEN vocab.phonetic != '' THEN vocab.phonetic ELSE excluded.phonetic END,
             meanings_json=CASE WHEN vocab.meanings_json != '[]' THEN vocab.meanings_json ELSE excluded.meanings_json END,
             ai_json=excluded.ai_json,
             created_at=CASE WHEN vocab.created_at > 0 THEN vocab.created_at ELSE excluded.created_at END,
             updated_at=excluded.updated_at`
        ).bind(
          key,
          word,
          ai.phonetic || '',
          JSON.stringify(ai.meanings || []),
          JSON.stringify(ai.examples || []),
          JSON.stringify(ai),
          createdAt,
          nextCount,
          now
        ).run();
      }
      return jsonResponse({ cached: false, ai, phonetic: (hit?.phonetic || ai.phonetic || '') });
    } catch (err) {
      return jsonResponse({ error: 'gemini_failed', detail: String(err?.message || err) }, 502);
    }
  }

  // 2.8 严谨直译接口（支持纯文本长段 & 截图多模态，默认 SSE 流式输出）
  if (subPath === 'translate' && request.method === 'POST') {
    const apiKey = (env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      return jsonResponse({ error: 'missing_api_key' }, 500);
    }

    const body = await request.json().catch(() => ({}));
    const text = String(body.text || '').trim();
    const imageBase64 = String(body.imageBase64 || '').trim();
    const mimeType = String(body.mimeType || 'image/jpeg').trim();
    const useStream = body.stream !== false;

    if (!text && !imageBase64) {
      return jsonResponse({ error: 'empty_input' }, 400);
    }

    const instruction =
      '你是专业严谨的英译中翻译专家。请严格按照字面意思与原文逻辑，将内容准确翻译成自然通顺的简体中文。' +
      '只输出最终中文译文，严禁添加任何解释、注释、标题、音标、原文重复、引号或客套话。如内容包含多段，保持原有分段。';

    const parts = [];
    if (imageBase64) {
      parts.push({
        text: text
          ? `${instruction}\n请先识别图片中的英文内容并翻译（补充说明：${text}）：`
          : `${instruction}\n请直接识别图片中的所有英文内容并翻译成中文：`,
      });
      parts.push({ inlineData: { mimeType, data: imageBase64 } });
    } else {
      parts.push({ text: `${instruction}\n\n原文：\n${text}` });
    }

    const payload = {
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.15,
      },
    };

    const models = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-lite-latest'];
    const suffix = useStream ? ':streamGenerateContent?alt=sse' : ':generateContent';
    let lastErr = 'translate_failed';

    for (const model of models) {
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}${suffix}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
            body: JSON.stringify(payload),
          }
        );
        if (!resp.ok) {
          const errText = await resp.text().catch(() => '');
          lastErr = `HTTP ${resp.status}: ${errText.slice(0, 180)}`;
          continue;
        }
        if (useStream) {
          return new Response(resp.body, {
            status: 200,
            headers: {
              'Content-Type': 'text/event-stream; charset=utf-8',
              'Cache-Control': 'no-store',
            },
          });
        }
        const data = await resp.json();
        const outParts = data?.candidates?.[0]?.content?.parts || [];
        const translation = outParts.filter((p) => p?.text && !p?.thought).map((p) => p.text).join('').trim();
        return jsonResponse({ translation });
      } catch (e) {
        lastErr = String(e?.message || e);
      }
    }

    return jsonResponse({ error: 'translate_failed', detail: lastErr }, 502);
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
             WHERE excluded.updated_at > folders.updated_at`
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
             WHERE excluded.updated_at > notes.updated_at`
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
          const aiJson = v.ai && typeof v.ai === 'object' ? JSON.stringify(v.ai) : '';
          stmts.push(
            db.prepare(
              `INSERT INTO vocab (word_key, word, phonetic, meanings_json, examples_json, phrases_json, word_forms_json, ai_json, full_fetched, created_at, query_count, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(word_key) DO UPDATE SET
                 phonetic=CASE WHEN excluded.phonetic != '' THEN excluded.phonetic ELSE vocab.phonetic END,
                 meanings_json=CASE WHEN excluded.meanings_json != '[]' THEN excluded.meanings_json ELSE vocab.meanings_json END,
                 examples_json=CASE WHEN excluded.examples_json != '[]' THEN excluded.examples_json ELSE vocab.examples_json END,
                 phrases_json=CASE WHEN excluded.phrases_json != '[]' THEN excluded.phrases_json ELSE vocab.phrases_json END,
                 word_forms_json=CASE WHEN excluded.word_forms_json != '[]' THEN excluded.word_forms_json ELSE vocab.word_forms_json END,
                 ai_json=CASE WHEN excluded.ai_json != '' THEN excluded.ai_json ELSE vocab.ai_json END,
                 full_fetched=MAX(vocab.full_fetched, excluded.full_fetched),
                 created_at=CASE WHEN vocab.created_at > 0 THEN vocab.created_at ELSE excluded.created_at END,
                 query_count=MAX(vocab.query_count, excluded.query_count),
                 updated_at=MAX(vocab.updated_at, excluded.updated_at)
               WHERE excluded.updated_at > vocab.updated_at
                  OR excluded.query_count > vocab.query_count
                  OR excluded.full_fetched > vocab.full_fetched
                  OR (excluded.ai_json != '' AND vocab.ai_json = '')
                  OR (excluded.phonetic != '' AND vocab.phonetic = '')
                  OR (excluded.meanings_json != '[]' AND vocab.meanings_json = '[]')`
            ).bind(
              k.toLowerCase(),
              v.word,
              v.phonetic || '',
              JSON.stringify(v.meanings || []),
              JSON.stringify(v.examples || []),
              JSON.stringify(v.phrases || []),
              JSON.stringify(v.wordForms || []),
              aiJson,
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
