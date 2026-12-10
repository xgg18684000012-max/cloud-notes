-- Cloudflare D1 数据库初始化表结构（纯文本备忘录 + 单词缓存库）

CREATE TABLE IF NOT EXISTS folders (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  folder_id TEXT NOT NULL,
  content TEXT NOT NULL,
  pinned INTEGER NOT NULL DEFAULT 0,
  deleted INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS vocab (
  word_key TEXT PRIMARY KEY,
  word TEXT NOT NULL,
  phonetic TEXT NOT NULL DEFAULT '',
  meanings_json TEXT NOT NULL DEFAULT '[]',
  examples_json TEXT NOT NULL DEFAULT '[]',
  query_count INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);
