const { saveKlines, updateSymbolMeta, getSymbol } = require('../db/repository');
const { fetchFullHistory, fetchIncremental, toTencentCode } = require('../sources/index');
const { getLogger } = require('../../logger');

const log = getLogger('services:kline');

/**
 * 全量拉取并存入数据库
 * @param {string} code - 内部 code 格式
 * @param {string} name
 * @param {string} [tencentCode]
 */
async function fetchAndStoreFullHistory(code, name, tencentCode) {
  const result = await fetchFullHistory(code, name, tencentCode);
  const saved = saveKlines(code, result.rawKlines);
  updateSymbolMeta(code, name, 'index', null);
  log.info('fetchAndStoreFullHistory: 完成 code=', code, '保存=', saved, '条, range=', result.earliest, '~', result.latest);
  return result;
}

/**
 * 增量拉取并存入数据库
 * @param {string} code
 * @param {string} name
 * @param {string} [tencentCode]
 */
async function fetchAndStoreIncremental(code, name, tencentCode) {
  const existing = getSymbol(code);
  const result = await fetchIncremental(code, name, tencentCode, existing?.latest_date);
  if (result.rawKlines.length > 0) {
    saveKlines(code, result.rawKlines);
    updateSymbolMeta(code, name, 'index', null);
  }
  log.info('fetchAndStoreIncremental: 完成 code=', code, '新增=', result.count, '条');
  return result;
}

/**
 * 拉取列表（带重试和日志）
 * @param {Array<{code:string,name:string,tencent?:string}>} symbols
 * @param {'full'|'incremental'} mode
 * @param {number} [delayMs=600]
 */
async function fetchListWithRetry(symbols, mode = 'full', delayMs = 600) {
  const results = [];
  for (let i = 0; i < symbols.length; i++) {
    const s = symbols[i];
    let lastError = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const fn = mode === 'incremental' ? fetchAndStoreIncremental : fetchAndStoreFullHistory;
        const r = await fn(s.code, s.name, s.tencent || toTencentCode(s.code));
        results.push({ code: s.code, name: s.name, success: true, ...r });
        log.info(`[${i + 1}/${symbols.length}] ${s.name}(${s.code}) OK, ${r.count || 0}条`);
        break;
      } catch (e) {
        lastError = e;
        log.warn(`[${i + 1}/${symbols.length}] ${s.name}(${s.code}) 重试 ${attempt + 1}: ${e.message}`);
        await new Promise(r => setTimeout(r, delayMs * (attempt + 1)));
      }
    }
    if (lastError && results[results.length - 1]?.code !== s.code) {
      results.push({ code: s.code, name: s.name, success: false, error: lastError.message });
      log.error(`[${i + 1}/${symbols.length}] ${s.name}(${s.code}) 最终失败: ${lastError.message}`);
    }
    await new Promise(r => setTimeout(r, delayMs));
  }
  return results;
}

module.exports = { fetchAndStoreFullHistory, fetchAndStoreIncremental, fetchListWithRetry };
