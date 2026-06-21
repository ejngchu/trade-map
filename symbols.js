const DEFAULT_SYMBOLS = [
  // 主要宽基指数（数据完整、可靠）
  { code: '1.000001', name: '上证指数', type: 'index', index_code: null, tencent: 'sh000001' },
  { code: '0.399001', name: '深证成指', type: 'index', index_code: null, tencent: 'sz399001' },
  { code: '1.000016', name: '上证50', type: 'index', index_code: null, tencent: 'sh000016' },
  { code: '1.000300', name: '沪深300', type: 'index', index_code: null, tencent: 'sh000300' },
  { code: '1.000905', name: '中证500', type: 'index', index_code: null, tencent: 'sh000905' },
  { code: '1.000852', name: '中证1000', type: 'index', index_code: null, tencent: 'sh000852' },
  { code: '0.399006', name: '创业板指', type: 'index', index_code: null, tencent: 'sz399006' },
  { code: '1.000688', name: '科创50', type: 'index', index_code: null, tencent: 'sh000688' },
  // 风格 / 主题指数（数据完整、可靠）
  { code: '1.000903', name: '中证100', type: 'index', index_code: null, tencent: 'sh000903' },
  { code: '1.000904', name: '中证200', type: 'index', index_code: null, tencent: 'sh000904' },
  { code: '1.000922', name: '中证红利', type: 'index', index_code: null, tencent: 'sh000922' },
  { code: '1.000510', name: '中证A500', type: 'index', index_code: null, tencent: 'sh000510' },
  { code: '11.000698', name: '科创100', type: 'index', index_code: null, tencent: 'sh000698' },
  { code: '0.399411', name: '红利低波100', type: 'index', index_code: null, tencent: 'sz399411' },
  { code: '0.399550', name: '央视50', type: 'index', index_code: null, tencent: 'sz399550' },
];

function getDefaultSymbols() {
  return DEFAULT_SYMBOLS.map(s => ({ ...s }));
}

function mergeWithDefaults(extraSymbols) {
  const seen = new Set();
  const merged = [];
  for (const s of DEFAULT_SYMBOLS) {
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
  for (const s of DEFAULT_SYMBOLS) {
    map[s.code] = s.name;
  }
  return map;
}

function getIndexList() {
  return DEFAULT_SYMBOLS.filter(s => s.type === 'index').map(s => ({ code: s.code, name: s.name }));
}

module.exports = {
  DEFAULT_SYMBOLS,
  getDefaultSymbols,
  mergeWithDefaults,
  getIndexMap,
  getIndexList,
};
