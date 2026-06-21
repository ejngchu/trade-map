/**
 * 指数/标的配置中心
 * - 从 indices.json 读取统一配置（Node 端和 Python 端共享同一份）
 * - 暴露与原有 API 兼容的函数（getDefaultSymbols, getIndexMap, getIndexList）
 */

const fs = require('fs');
const path = require('path');

const INDICES_JSON_PATH = path.join(__dirname, 'indices.json');

// 全局缓存
let _cachedSymbols = null;

function _loadJson() {
  if (_cachedSymbols) return _cachedSymbols;
  if (!fs.existsSync(INDICES_JSON_PATH)) {
    console.warn('[symbols] 未找到 indices.json，回退到旧版默认配置');
    return _legacyFallback();
  }
  try {
    const raw = fs.readFileSync(INDICES_JSON_PATH, 'utf-8');
    const config = JSON.parse(raw);
    _cachedSymbols = config.map(item => ({
      code: item.code,
      name: item.name,
      type: 'index',
      index_code: null,
      category: item.category || '指数',
      subCategory: item.subCategory || '其他',
      sources: item.sources || { sina: null, eastmoney: null },
      sina: (item.sources && item.sources.sina) || null,
      eastmoney: (item.sources && item.sources.eastmoney) || null,
      hasValuation: !!item.hasValuation,
      recommendedBenchmark: !!item.recommendedBenchmark,
    }));
    return _cachedSymbols;
  } catch (e) {
    console.error('[symbols] 解析 indices.json 失败:', e.message);
    return _legacyFallback();
  }
}

function _legacyFallback() {
  // 与旧版 DEFAULT_SYMBOLS 保持一致的最小集合
  return [
    { code: '1.000300', name: '沪深300', type: 'index', index_code: null, category: '宽基', subCategory: '大盘', sina: 'sh000300' },
    { code: '1.000905', name: '中证500', type: 'index', index_code: null, category: '宽基', subCategory: '中盘', sina: 'sh000905' },
    { code: '1.000852', name: '中证1000', type: 'index', index_code: null, category: '宽基', subCategory: '小盘', sina: 'sh000852' },
    { code: '0.399006', name: '创业板指', type: 'index', index_code: null, category: '创业板', subCategory: '大盘', sina: 'sz399006' },
  ];
}

function getDefaultSymbols() {
  return _loadJson().map(s => ({ ...s }));
}

function mergeWithDefaults(extraSymbols) {
  const seen = new Set();
  const merged = [];
  for (const s of _loadJson()) {
    seen.add(s.code);
    merged.push({ ...s });
  }
  for (const s of (extraSymbols || [])) {
    if (!seen.has(s.code)) {
      seen.add(s.code);
      merged.push({ ...s });
    }
  }
  return merged;
}

function getIndexMap() {
  const map = {};
  for (const s of _loadJson()) {
    map[s.code] = s.name;
  }
  return map;
}

function getIndexList() {
  return _loadJson()
    .filter(s => s.type === 'index')
    .map(s => ({ code: s.code, name: s.name, category: s.category, subCategory: s.subCategory }));
}

module.exports = {
  getDefaultSymbols,
  mergeWithDefaults,
  getIndexMap,
  getIndexList,
};
