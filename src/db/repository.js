/**
 * Repository 层
 * 替代原 db.js 的 CRUD 函数，数据访问的唯一入口
 */
const { getDb, initSchema, getStmts } = require('./index');
const { isValidKline, aggregateDailyToPeriod, normalizePeriod } = require('../schemas/kline');
const { getLogger } = require('../../logger');

const log = getLogger('db:repository');

// 确保 schema 已初始化
initSchema();

function saveKlines(code, klines, period = 'day') {
  if (!Array.isArray(klines) || klines.length === 0) {
    log.warn('saveKlines: 空数据，跳过写入 code=', code);
    return 0;
  }
  const valid = klines.filter(k => isValidKline(k));
  if (valid.length === 0) {
    log.warn('saveKlines: 无有效K线数据，跳过 code=', code);
    return 0;
  }
  const db = getDb();
  const stmts = getStmts();
  try {
    const tx = db.transaction((items) => {
      for (const k of items) {
        stmts.insertKline.run(
          code, k.date, k.open, k.high, k.low, k.close, k.volume || null, period
        );
      }
    });
    tx(valid);
    log.debug('saveKlines: code=' + code + ' period=' + period + ' rows=' + valid.length +
      ' range=' + valid[0].date + '~' + valid[valid.length - 1].date);
    return valid.length;
  } catch (e) {
    log.error('saveKlines: 写入失败 code=', code, 'error=', e);
    throw e;
  }
}

function updateSymbolMeta(code, name, type, index_code) {
  try {
    const stmts = getStmts();
    const stats = getDb().prepare(
      'SELECT COUNT(*) as cnt, MIN(date) as min_d, MAX(date) as max_d FROM klines WHERE code = ?'
    ).get(code);
    stmts.upsertSymbol.run(
      code, name, type, index_code || null,
      new Date().toISOString(),
      stats.cnt, stats.min_d, stats.max_d
    );
    log.debug('updateSymbolMeta: code=' + code + ' name=' + name + ' count=' + stats.cnt);
  } catch (e) {
    log.error('updateSymbolMeta: 失败 code=', code, 'error=', e);
    throw e;
  }
}

function getKlines(code, period = 'day') {
  try {
    const stmts = getStmts();
    const normalizedPeriod = normalizePeriod(period);
    const rows = stmts.selectKlinesByCode.all(code, 'day');
    if (!rows || rows.length === 0) {
      log.debug('getKlines: 无数据 code=', code);
      return [];
    }
    if (normalizedPeriod === 'day') return rows;
    const aggregated = aggregateDailyToPeriod(rows, normalizedPeriod);
    log.debug('getKlines: code=' + code + ' period=' + period + ' original=' + rows.length + ' aggregated=' + aggregated.length);
    return aggregated;
  } catch (e) {
    log.error('getKlines: 查询失败 code=', code, 'error=', e);
    throw e;
  }
}

function getSymbol(code) {
  try {
    const stmts = getStmts();
    return stmts.selectSymbol.get(code) || null;
  } catch (e) {
    log.error('getSymbol: 查询失败 code=', code, 'error=', e);
    throw e;
  }
}

function getAllSymbols() {
  try {
    const stmts = getStmts();
    return stmts.selectAllSymbols.all();
  } catch (e) {
    log.error('getAllSymbols: 查询失败 error=', e);
    return [];
  }
}

function getSymbolSummary(code) {
  try {
    const meta = getSymbol(code);
    if (!meta) return null;
    const latest = getDb().prepare(
      "SELECT * FROM klines WHERE code = ? AND period = 'day' ORDER BY date DESC LIMIT 1"
    ).get(code);
    const earliest = getDb().prepare(
      "SELECT * FROM klines WHERE code = ? AND period = 'day' ORDER BY date ASC LIMIT 1"
    ).get(code);
    return { meta, latest, earliest };
  } catch (e) {
    log.error('getSymbolSummary: 查询失败 code=', code, 'error=', e);
    throw e;
  }
}

function deleteSymbol(code) {
  try {
    const stmts = getStmts();
    const info = getDb().prepare('SELECT COUNT(*) as cnt FROM klines WHERE code = ?').get(code);
    stmts.deleteKlines.run(code);
    stmts.deleteSymbol.run(code);
    log.info('deleteSymbol: code=' + code + ' 删除K线=' + (info?.cnt || 0) + '条');
  } catch (e) {
    log.error('deleteSymbol: 失败 code=', code, 'error=', e);
    throw e;
  }
}

function getDbStats() {
  try {
    const db = getDb();
    const totalKlines = db.prepare("SELECT COUNT(*) as cnt FROM klines WHERE period = ?").get('day').cnt;
    const totalSymbols = db.prepare('SELECT COUNT(*) as cnt FROM symbols').get().cnt;
    const byType = db.prepare('SELECT type, COUNT(*) as cnt FROM symbols GROUP BY type').all();
    return { totalKlines, totalSymbols, byType };
  } catch (e) {
    log.error('getDbStats: 失败 error=', e);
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
};
