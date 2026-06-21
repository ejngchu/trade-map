const { fetchKline: fetchFromTencent, toTencentCode } = require('./tencent');
const { fetchKline: fetchFromSina } = require('./sina');
const { getLogger } = require('../../logger');

const log = getLogger('sources');

/**
 * 从多个数据源获取完整历史 K线（带回退）
 * @param {string} code - 内部 code 格式，如 '1.000001'
 * @param {string} name
 * @param {string} [tencentCode] - 腾讯 code 格式，可选
 * @returns {Promise<{count:number, earliest:string, latest:string, sources:string}>}
 */
async function fetchFullHistory(code, name, tencentCode) {
  const tc = tencentCode || toTencentCode(code);
  let allKlines = [];
  const sources = [];

  try {
    const batch1 = await fetchFromTencent(tc, '2014-01-01', '2018-03-19', 2000);
    allKlines = allKlines.concat(batch1);
    sources.push('tencent:2014-2018(' + batch1.length + ')');
    await new Promise(r => setTimeout(r, 500));
    const batch2 = await fetchFromTencent(tc, '2018-03-20', '', 2000);
    allKlines = allKlines.concat(batch2);
    sources.push('tencent:2018-now(' + batch2.length + ')');
  } catch (e) {
    log.warn('腾讯主源失败, 尝试新浪: code=', tc, 'error=', e.message);
    try {
      const sina = await fetchFromSina(tc, 5000);
      allKlines = sina;
      sources.push('sina(' + sina.length + ')');
    } catch (e2) {
      log.error('新浪也失败: code=', tc, 'error=', e2.message);
      throw new Error('所有数据源失败: ' + e.message);
    }
  }

  if (allKlines.length === 0) {
    throw new Error('所有数据源均返回空');
  }

  const byDate = new Map();
  for (const k of allKlines) {
    if (k && k.date && !isNaN(k.close)) {
      byDate.set(k.date, k);
    }
  }
  const deduped = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  log.info('fetchFullHistory: 完成 code=', code, 'count=', deduped.length,
    'range=', deduped[0].date, '~', deduped[deduped.length - 1].date,
    'sources=', sources.join(' + '));
  return {
    count: deduped.length,
    earliest: deduped[0].date,
    latest: deduped[deduped.length - 1].date,
    sources: sources.join(' + '),
    rawKlines: deduped,
  };
}

/**
 * 增量拉取 K线数据（带回退）
 * @param {string} code
 * @param {string} name
 * @param {string} [tencentCode]
 * @param {string} [latestDate] - 最新已有日期
 * @returns {Promise<{count:number, incremental:boolean, earliest:string, latest:string, rawKlines:Array}>}
 */
async function fetchIncremental(code, name, tencentCode, latestDate) {
  const tc = tencentCode || toTencentCode(code);
  let startDate = '2014-01-01';
  let label = '初始化';
  if (latestDate) {
    const d = new Date(latestDate);
    d.setDate(d.getDate() - 10);
    startDate = d.toISOString().substring(0, 10);
    label = '增量';
  }
  log.info('fetchIncremental: code=', code, 'mode=', label, 'startDate=', startDate);

  let klines = [];
  try {
    klines = await fetchFromTencent(tc, startDate, '', 2000);
  } catch (e) {
    try {
      klines = await fetchFromSina(tc, 500);
    } catch (e2) {
      log.warn('fetchIncremental: 所有源失败 code=', code, 'error=', e.message);
      return { count: 0, incremental: true, label, rawKlines: [] };
    }
  }

  if (klines.length === 0) {
    return { count: 0, incremental: true, label, rawKlines: [] };
  }

  const byDate = new Map();
  for (const k of klines) {
    if (k && k.date && !isNaN(k.close)) byDate.set(k.date, k);
  }
  const deduped = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  log.info('fetchIncremental: 完成 code=', code, '新增=', deduped.length, 'range=', deduped[0].date, '~', deduped[deduped.length - 1].date);
  return {
    count: deduped.length,
    incremental: true,
    label,
    earliest: deduped[0].date,
    latest: deduped[deduped.length - 1].date,
    rawKlines: deduped,
  };
}

module.exports = { fetchFullHistory, fetchIncremental, toTencentCode };
