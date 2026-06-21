const { getAllSymbols, deleteSymbol: dbDeleteSymbol } = require('../db/repository');
const { getLogger } = require('../../logger');

const log = getLogger('services:symbol');

const DEFAULT_SYMBOLS = [
  { code: '1.000001', name: '上证指数', type: 'index', index_code: null, tencent: 'sh000001' },
  { code: '0.399001', name: '深证成指', type: 'index', index_code: null, tencent: 'sz399001' },
  { code: '1.000016', name: '上证50', type: 'index', index_code: null, tencent: 'sh000016' },
  { code: '1.000300', name: '沪深300', type: 'index', index_code: null, tencent: 'sh000300' },
  { code: '1.000905', name: '中证500', type: 'index', index_code: null, tencent: 'sh000905' },
  { code: '1.000852', name: '中证1000', type: 'index', index_code: null, tencent: 'sh000852' },
  { code: '0.399006', name: '创业板指', type: 'index', index_code: null, tencent: 'sz399006' },
  { code: '1.000688', name: '科创50', type: 'index', index_code: null, tencent: 'sh000688' },
  { code: '1.000903', name: '中证100', type: 'index', index_code: null, tencent: 'sh000903' },
  { code: '1.000904', name: '中证200', type: 'index', index_code: null, tencent: 'sh000904' },
  { code: '1.000922', name: '中证红利', type: 'index', index_code: null, tencent: 'sh000922' },
  { code: '1.000510', name: '中证A500', type: 'index', index_code: null, tencent: 'sh000510' },
  { code: '11.000698', name: '科创100', type: 'index', index_code: null, tencent: 'sh000698' },
  { code: '0.399411', name: '红利低波100', type: 'index', index_code: null, tencent: 'sz399411' },
  { code: '0.399550', name: '央视50', type: 'index', index_code: null, tencent: 'sz399550' },
];

/**
 * 获取默认指数列表（用于下拉选择器）
 */
function getIndexList() {
  return DEFAULT_SYMBOLS.map(s => ({ code: s.code, name: s.name }));
}

/**
 * 获取默认标的（用于首次初始化）
 */
function getDefaultSymbols() {
  return DEFAULT_SYMBOLS.map(s => ({ ...s }));
}

/**
 * 获取数据库中所有标的
 */
function getAll() {
  return getAllSymbols();
}

/**
 * 删除标的
 */
function remove(code) {
  dbDeleteSymbol(code);
  log.info('removeSymbol: code=', code);
}

module.exports = { getIndexList, getDefaultSymbols, getAll, remove };
