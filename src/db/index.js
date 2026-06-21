/**
 * 数据库初始化层
 * 表结构：klines, symbols, lark_cache
 * 兼容旧数据库（自动迁移缺失列）
 */
const Database = require('better-sqlite3');
const path = require('path');
const { getLogger } = require('../../logger');

const log = getLogger('db');
const DB_PATH = path.join(__dirname, '../../trade-map.db');

/** @type {import('better-sqlite3').Database} */
let _db = null;

function getDb() {
  if (!_db) {
    _db = new Database(DB_PATH);
    _db.pragma('journal_mode = WAL');
    _db.pragma('synchronous = NORMAL');
    log.info('SQLite 已打开:', DB_PATH);
  }
  return _db;
}

function initSchema() {
  const db = getDb();

  // ——— klines 表 ———
  db.exec(`
    CREATE TABLE IF NOT EXISTS klines (
      code TEXT NOT NULL,
      date TEXT NOT NULL,
      open REAL, high REAL, low REAL, close REAL, volume REAL,
      period TEXT DEFAULT 'day',
      pe REAL, pb REAL, dyr REAL,
      PRIMARY KEY (code, date, period)
    )
  `);
  // 旧表迁移：添加 period / 估值字段
  const klineCols = db.prepare("PRAGMA table_info(klines)").all().map(r => r.name);
  for (const col of ['period', 'pe', 'pb', 'dyr']) {
    if (!klineCols.includes(col)) {
      db.exec(`ALTER TABLE klines ADD COLUMN ${col} ${col === 'period' ? "TEXT DEFAULT 'day'" : 'REAL'}`);
      log.info('[db] 已添加列: klines.' + col);
    }
  }
  // 填充旧行的 period（若为 NULL）
  try {
    const cnt = db.prepare("SELECT COUNT(*) AS cnt FROM klines WHERE period IS NULL").get().cnt;
    if (cnt > 0) {
      db.prepare("UPDATE klines SET period = 'day' WHERE period IS NULL").run();
      log.info('[db] 已填充 ' + cnt + ' 行 NULL period 为 day');
    }
  } catch (e) { /* 忽略 */ }

  // ——— symbols 表 ———
  db.exec(`
    CREATE TABLE IF NOT EXISTS symbols (
      code TEXT PRIMARY KEY,
      name TEXT, type TEXT, index_code TEXT,
      last_update TEXT, count INTEGER DEFAULT 0,
      earliest_date TEXT, latest_date TEXT,
      source TEXT
    )
  `);
  // 旧表迁移：添加 source 列
  const symCols = db.prepare("PRAGMA table_info(symbols)").all().map(r => r.name);
  if (!symCols.includes('source')) {
    try {
      db.exec("ALTER TABLE symbols ADD COLUMN source TEXT");
      log.info('[db] 已添加列: symbols.source');
    } catch (e) { /* 已存在则忽略 */ }
  }

  // ——— lark_cache 表 ———
  db.exec(`
    CREATE TABLE IF NOT EXISTS lark_cache (
      key TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL
    )
  `);

  // ——— 索引 ———
  db.exec("CREATE INDEX IF NOT EXISTS idx_klines_code ON klines(code)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_klines_date ON klines(date)");

  log.info('[db] 数据库表结构已初始化');
}

// ——— 预编译语句 ———
let _stmts = null;
function getStmts() {
  if (_stmts) return _stmts;
  const db = getDb();
  _stmts = {
    insertKline: db.prepare(
      'INSERT OR REPLACE INTO klines (code, date, open, high, low, close, volume, period) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ),
    upsertSymbol: db.prepare(
      'INSERT OR REPLACE INTO symbols (code, name, type, index_code, last_update, count, earliest_date, latest_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ),
    selectKlinesByCode: db.prepare(
      'SELECT date, open, high, low, close, volume FROM klines WHERE code = ? AND period = ? ORDER BY date ASC'
    ),
    selectSymbol: db.prepare('SELECT * FROM symbols WHERE code = ?'),
    selectAllSymbols: db.prepare('SELECT * FROM symbols ORDER BY type, code'),
    deleteKlines: db.prepare('DELETE FROM klines WHERE code = ?'),
    deleteSymbol: db.prepare('DELETE FROM symbols WHERE code = ?'),
    insertLarkCache: db.prepare(
      'INSERT OR REPLACE INTO lark_cache (key, data, updated_at) VALUES (?, ?, ?)'
    ),
    selectLarkCache: db.prepare('SELECT data, updated_at FROM lark_cache WHERE key = ?'),
    deleteLarkCache: db.prepare('DELETE FROM lark_cache WHERE key = ?'),
  };
  return _stmts;
}

module.exports = { getDb, initSchema, getStmts };
