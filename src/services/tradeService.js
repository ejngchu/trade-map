const { getTradeRecords, getHoldingRecords, getLarkStatus } = require('../sources/lark');
const { getLarkCache, saveLarkCache, invalidateLarkCache } = require('../db/lark-cache');
const { getLogger } = require('../../logger');

const log = getLogger('services:trade');

// ——— 内存缓存（5分钟 TTL）———
let _cache = null;
let _cacheTime = 0;
let _cacheStale = false;
const CACHE_TTL = 5 * 60 * 1000;

function cleanField(value) {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.filter(v => v !== null && v !== undefined).join(',');
  return value;
}

function classifyTrades(trades, holdings) {
  const codeToCategory = {};
  const codeToName = {};
  const categoryInfo = {};
  holdings.forEach((h) => {
    const code = cleanField(h['代码']);
    const category = cleanField(h['二级组合']) || '未分类';
    const name = cleanField(h['名称']);
    if (code) {
      codeToCategory[code] = category;
      codeToName[code] = name;
      if (!categoryInfo[category]) categoryInfo[category] = { products: {}, count: 0 };
      if (!categoryInfo[category].products[code]) categoryInfo[category].products[code] = { code, name };
      categoryInfo[category].count++;
    }
  });
  const categorizedTrades = trades.map((t) => {
    const code = cleanField(t['代码']);
    const category = codeToCategory[code] || '未分类';
    const name = codeToName[code] || cleanField(t['名称']) || code;
    const direction = cleanField(t['方向']) || '';
    const shares = parseFloat(t['份额']) || 0;
    const amount = parseFloat(t['金额']) || 0;
    const cost = parseFloat(t['成本']) || 0;
    const profit = parseFloat(t['收益']) || 0;
    const returnRate = cleanField(t['收益率']) || '';
    const date = cleanField(t['交易日期']) || '';
    return { code, name, category, date, direction, shares, amount, cost, profit, returnRate };
  });
  if (!categoryInfo['未分类']) categoryInfo['未分类'] = { products: {}, count: 0 };
  return { categories: Object.keys(categoryInfo).sort(), categoryInfo, allTrades: categorizedTrades };
}

function groupTradesByCategory(data) {
  const byCategory = {};
  data.categories.forEach((cat) => { byCategory[cat] = { info: data.categoryInfo[cat], trades: [] }; });
  data.allTrades.forEach((t) => {
    if (!byCategory[t.category]) byCategory[t.category] = { info: { products: {}, count: 0 }, trades: [] };
    byCategory[t.category].trades.push(t);
  });
  Object.values(byCategory).forEach((cat) => {
    cat.trades.sort((a, b) => new Date(a.date) - new Date(b.date));
  });
  return byCategory;
}

/**
 * 获取交易数据（带多层缓存）
 * @param {{ forceRefresh?: boolean }} [options]
 * @returns {{ data: object, stale: boolean }}
 */
function getTradeData(options = {}) {
  const { forceRefresh = false } = options;
  const now = Date.now();

  if (!forceRefresh && _cache && now - _cacheTime < CACHE_TTL) {
    return { data: _cache, stale: false };
  }

  // 先查持久化缓存（不依赖内存TTL，进程重启后可命中）
  const CACHE_KEY_TRADES = 'trades';
  const CACHE_KEY_HOLDINGS = 'holdings';
  const persistedTrades = !forceRefresh ? getLarkCache(CACHE_KEY_TRADES) : null;
  const persistedHoldings = !forceRefresh ? getLarkCache(CACHE_KEY_HOLDINGS) : null;

  try {
    let trades, holdings;
    if (persistedTrades && persistedHoldings) {
      // 命中持久化缓存
      log.info('从持久化缓存获取飞书数据');
      trades = persistedTrades.data;
      holdings = persistedHoldings.data;
    } else {
      log.info('从飞书 Base 读取数据...');
      trades = getTradeRecords();
      holdings = getHoldingRecords();
      log.info(`读取完成: ${trades.length} 条交易记录, ${holdings.length} 条持仓记录`);
      // 写入持久化缓存
      saveLarkCache(CACHE_KEY_TRADES, trades);
      saveLarkCache(CACHE_KEY_HOLDINGS, holdings);
    }

    const result = classifyTrades(trades, holdings);
    _cache = result;
    _cacheTime = now;
    _cacheStale = false;
    return { data: result, stale: false };
  } catch (err) {
    if (_cache) {
      log.warn('飞书数据获取失败，使用过期缓存:', err.message);
      _cacheStale = true;
      return { data: _cache, stale: true };
    }
    log.error('飞书数据获取失败且无缓存:', err.message);
    throw err;
  }
}

/**
 * 获取汇总数据
 */
function getSummary() {
  const { data, stale } = getTradeData();
  const byCategory = groupTradesByCategory(data);
  const totalBuy = data.allTrades.filter(t => t.amount > 0).reduce((s, t) => s + t.amount, 0);
  const totalSell = Math.abs(data.allTrades.filter(t => t.amount < 0).reduce((s, t) => s + t.amount, 0));
  const totalProfit = data.allTrades.reduce((s, t) => s + t.profit, 0);
  const categoryStats = data.categories.map((cat) => {
    const catData = byCategory[cat];
    const trades = catData.trades;
    const catBuy = trades.filter(t => t.amount > 0).reduce((s, t) => s + t.amount, 0);
    const catSell = Math.abs(trades.filter(t => t.amount < 0).reduce((s, t) => s + t.amount, 0));
    const catProfit = trades.reduce((s, t) => s + t.profit, 0);
    const products = Object.values(catData.info.products);
    return { name: cat, tradeCount: trades.length, totalBuy: parseFloat(catBuy.toFixed(2)), totalSell: parseFloat(catSell.toFixed(2)), totalProfit: parseFloat(catProfit.toFixed(2)), products };
  });
  return {
    totalTrades: data.allTrades.length,
    totalCategories: data.categories.length,
    totalBuy: parseFloat(totalBuy.toFixed(2)),
    totalSell: parseFloat(totalSell.toFixed(2)),
    totalProfit: parseFloat(totalProfit.toFixed(2)),
    categories: data.categories,
    categoryStats,
    dataStale: stale,
  };
}

/**
 * 获取指定分类的详情数据
 */
function getCategoryData(categoryName, indexCode, period = 'day') {
  // 这里 indexCode 和 period 的 K线数据由 klineService 提供
  // 返回分类元数据 + 交易列表
  const { data, stale } = getTradeData();
  const byCategory = groupTradesByCategory(data);
  const catData = byCategory[categoryName];
  if (!catData) return null;
  return {
    category: categoryName,
    products: Object.values(catData.info.products),
    trades: catData.trades,
    dataStale: stale,
  };
}

function refreshCache() {
  _cache = null;
  _cacheTime = 0;
  _cacheStale = false;
  invalidateLarkCache('trades');
  invalidateLarkCache('holdings');
  log.info('交易缓存已刷新');
}

function getLarkStatusInfo() {
  return getLarkStatus();
}

module.exports = { getTradeData, getSummary, getCategoryData, refreshCache, getLarkStatusInfo };
