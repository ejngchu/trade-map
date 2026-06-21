const Database = require('better-sqlite3');
const path = require('path');
const { getLogger } = require('./logger');

const log = getLogger('db');
const DB_PATH = path.join(__dirname, 'trade-map.db');
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
log.info('SQLite 已打开:', DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS klines (
    code TEXT NOT NULL,
    date TEXT NOT NULL,
    open REAL,
    high REAL,
    low REAL,
    close REAL,
    volume REAL,
    PRIMARY KEY (code, date)
  );

  CREATE TABLE IF NOT EXISTS symbols (
    code TEXT PRIMARY KEY,
    name TEXT,
    type TEXT,
    index_code TEXT,
    last_update TEXT,
    count INTEGER DEFAULT 0,
    earliest_date TEXT,
    latest_date TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_klines_code ON klines(code);
  CREATE INDEX IF NOT EXISTS idx_klines_date ON klines(date);
`);

const stmtInsertKline = db.prepare(
  'INSERT OR REPLACE INTO klines (code, date, open, high, low, close, volume) VALUES (?, ?, ?, ?, ?, ?, ?)'
);

const stmtUpsertSymbol = db.prepare(
  'INSERT OR REPLACE INTO symbols (code, name, type, index_code, last_update, count, earliest_date, latest_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
);

const stmtSelectKlines = db.prepare(
  'SELECT date, open, high, low, close, volume FROM klines WHERE code = ? ORDER BY date ASC'
);

const stmtSelectSymbol = db.prepare('SELECT * FROM symbols WHERE code = ?');
const stmtSelectAllSymbols = db.prepare('SELECT * FROM symbols ORDER BY type, code');
const stmtDeleteKlines = db.prepare('DELETE FROM klines WHERE code = ?');
const stmtDeleteSymbol = db.prepare('DELETE FROM symbols WHERE code = ?');

function saveKlines(code, klines) {
  if (!Array.isArray(klines) || klines.length === 0) {
    log.warn('saveKlines: 空数据，跳过写入 code=', code);
    return 0;
  }
  const tx = db.transaction((items) => {
    for (const k of items) {
      stmtInsertKline.run(code, k.date, k.open, k.high, k.low, k.close, k.volume || null);
    }
  });
  try {
    tx(klines);
    log.debug('saveKlines: code=', code, 'rows=', klines.length, 'firstDate=', klines[0].date, 'lastDate=', klines[klines.length - 1].date);
    return klines.length;
  } catch (e) {
    log.error('saveKlines: 写入失败 code=', code, 'error=', e);
    throw e;
  }
}

function updateSymbolMeta(code, name, type, index_code) {
  try {
    const stats = db.prepare(
      'SELECT COUNT(*) as cnt, MIN(date) as min_d, MAX(date) as max_d FROM klines WHERE code = ?'
    ).get(code);
    stmtUpsertSymbol.run(
      code, name, type, index_code || null,
      new Date().toISOString(),
      stats.cnt, stats.min_d, stats.max_d
    );
    log.debug('updateSymbolMeta: code=', code, 'name=', name, 'count=', stats.cnt, 'range=', stats.min_d, '~', stats.max_d);
  } catch (e) {
    log.error('updateSymbolMeta: 失败 code=', code, 'error=', e);
    throw e;
  }
}

function getKlines(code, period) {
  try {
    const rows = stmtSelectKlines.all(code);
    if (!rows || rows.length === 0) {
      log.debug('getKlines: 无数据 code=', code);
      return [];
    }
    if (period === 'day' || !period || period === 'daily') {
      log.debug('getKlines: code=', code, 'rows=', rows.length);
      return rows;
    }
    const aggregated = aggregateKlines(rows, period);
    log.debug('getKlines: code=', code, 'period=', period, 'original=', rows.length, 'aggregated=', aggregated.length);
    return aggregated;
  } catch (e) {
    log.error('getKlines: 查询失败 code=', code, 'error=', e);
    throw e;
  }
}

function aggregateKlines(dailyRows, period) {
  const result = [];
  let bucket = null;

  const bucketKey = (dateStr) => {
    const d = new Date(dateStr);
    if (period === 'week' || period === 'weekly') {
      const tmp = new Date(d);
      const day = tmp.getDay() || 7;
      tmp.setDate(tmp.getDate() + (7 - day));
      return tmp.toISOString().substring(0, 10);
    }
    if (period === 'month' || period === 'monthly') {
      return dateStr.substring(0, 7) + '-01';
    }
    return dateStr;
  };

  for (const row of dailyRows) {
    const key = bucketKey(row.date);
    if (!bucket || bucket.key !== key) {
      if (bucket) {
        result.push({
          date: bucket.key,
          open: bucket.open,
          high: bucket.high,
          low: bucket.low,
          close: bucket.close,
          volume: bucket.volume,
        });
      }
      bucket = {
        key,
        open: row.open,
        high: row.high,
        low: row.low,
        close: row.close,
        volume: row.volume || 0,
      };
    } else {
      bucket.high = Math.max(bucket.high, row.high);
      bucket.low = Math.min(bucket.low, row.low);
      bucket.close = row.close;
      bucket.volume = (bucket.volume || 0) + (row.volume || 0);
    }
  }
  if (bucket) {
    result.push({
      date: bucket.key,
      open: bucket.open,
      high: bucket.high,
      low: bucket.low,
      close: bucket.close,
      volume: bucket.volume,
    });
  }
  return result;
}

function getSymbol(code) {
  return stmtSelectSymbol.get(code);
}

function getAllSymbols() {
  return stmtSelectAllSymbols.all();
}

function getSymbolSummary(code) {
  const meta = stmtSelectSymbol.get(code);
  if (!meta) return null;
  const latest = db.prepare(
    'SELECT * FROM klines WHERE code = ? ORDER BY date DESC LIMIT 1'
  ).get(code);
  const earliest = db.prepare(
    'SELECT * FROM klines WHERE code = ? ORDER BY date ASC LIMIT 1'
  ).get(code);
  return { meta, latest, earliest };
}

function deleteSymbol(code) {
  try {
    const klineInfo = db.prepare('SELECT COUNT(*) as cnt FROM klines WHERE code = ?').get(code);
    stmtDeleteKlines.run(code);
    stmtDeleteSymbol.run(code);
    log.info('deleteSymbol: code=', code, '删除K线=', klineInfo?.cnt || 0, '条');
  } catch (e) {
    log.error('deleteSymbol: 失败 code=', code, 'error=', e);
    throw e;
  }
}

function getDbStats() {
  try {
    const totalKlines = db.prepare('SELECT COUNT(*) as cnt FROM klines').get().cnt;
    const totalSymbols = db.prepare('SELECT COUNT(*) as cnt FROM symbols').get().cnt;
    const byType = db.prepare(
      'SELECT type, COUNT(*) as cnt FROM symbols GROUP BY type'
    ).all();
    log.debug('getDbStats: totalKlines=', totalKlines, 'totalSymbols=', totalSymbols);
    return { totalKlines, totalSymbols, byType, dbPath: DB_PATH };
  } catch (e) {
    log.error('getDbStats: 失败', e);
    throw e;
  }
}

module.exports = {
  saveKlines,
  updateSymbolMeta,
  getKlines,
  getSymbol,
  getAllSymbols,
  getSymbolSummary,
  deleteSymbol,
  getDbStats,
  db,
};
