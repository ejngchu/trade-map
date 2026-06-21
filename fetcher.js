const https = require('https');
const { saveKlines, updateSymbolMeta, getSymbol } = require('./db');
const { getLogger } = require('./logger');

const log = getLogger('fetcher');

function httpsGetJson(url, timeoutMs = 20000, extraHeaders = null) {
  return new Promise((resolve, reject) => {
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'application/json, text/plain, */*',
      ...extraHeaders,
    };
    const req = https.get(url, { headers, timeout: timeoutMs }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { reject(new Error('JSON: ' + e.message + ' raw=' + data.substring(0, 200))); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

function toTencentCode(code) {
  if (code.startsWith('11.')) return 'sh' + code.substring(3);
  if (code.startsWith('1.')) return 'sh' + code.substring(2);
  if (code.startsWith('0.')) return 'sz' + code.substring(2);
  return code;
}

async function fetchKlineFromTencent(tencentCode, start, end, count) {
  log.debug('fetchKlineFromTencent: code=', tencentCode, 'start=', start, 'end=', end);
  const url = `https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${tencentCode},day,${start || ''},${end || ''},${count || 2000},qfq`;
  const json = await httpsGetJson(url, 20000, { 'Referer': 'https://stock.qq.com/' });
  if (!json || json.code !== 0 || !json.data) {
    throw new Error('API异常: code=' + (json ? json.code : 'null'));
  }
  const stockData = json.data[tencentCode];
  if (!stockData || !Array.isArray(stockData.day) || stockData.day.length === 0) {
    throw new Error('无数据: ' + tencentCode);
  }
  return stockData.day.map((row) => ({
    date: row[0],
    open: parseFloat(row[1]),
    close: parseFloat(row[2]),
    high: parseFloat(row[3]),
    low: parseFloat(row[4]),
    volume: parseFloat(row[5] || 0),
  }));
}

async function fetchKlineFromSina(sinaCode, maxDays = 5000) {
  log.debug('fetchKlineFromSina: code=', sinaCode, 'maxDays=', maxDays);
  const url = `https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol=${sinaCode}&scale=240&ma=no&datatype=json&datalen=${maxDays}`;
  const json = await httpsGetJson(url, 20000, { 'Referer': 'https://finance.sina.com.cn' });
  if (!Array.isArray(json) || json.length === 0) {
    throw new Error('Sina无数据: ' + sinaCode);
  }
  return json.map((r) => ({
    date: r.day.substring(0, 10),
    open: parseFloat(r.open),
    close: parseFloat(r.close),
    high: parseFloat(r.high),
    low: parseFloat(r.low),
    volume: parseFloat(r.volume || 0),
  }));
}

async function fetchFullHistory(code, name, tencentCode) {
  log.info('fetchFullHistory: 开始拉取 code=', code, 'name=', name || code);
  const tc = tencentCode || toTencentCode(code);
  let allKlines = [];
  const sources = [];

  try {
    const batch1 = await fetchKlineFromTencent(tc, '2014-01-01', '2018-03-19', 2000);
    allKlines = allKlines.concat(batch1);
    sources.push('tencent:2014-2018(' + batch1.length + ')');
    await new Promise(r => setTimeout(r, 500));
    const batch2 = await fetchKlineFromTencent(tc, '2018-03-20', '', 2000);
    allKlines = allKlines.concat(batch2);
    sources.push('tencent:2018-now(' + batch2.length + ')');
  } catch (e) {
    log.warn('腾讯主源失败, 尝试新浪: code=', tc, 'error=', e.message);
    try {
      const sina = await fetchKlineFromSina(tc, 5000);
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

  saveKlines(code, deduped);
  updateSymbolMeta(code, name || code, 'index', null);
  log.info('fetchFullHistory: 完成 code=', code, 'count=', deduped.length, 'range=', deduped[0].date, '~', deduped[deduped.length - 1].date);
  return {
    count: deduped.length,
    earliest: deduped[0].date,
    latest: deduped[deduped.length - 1].date,
    sources: sources.join(' + '),
  };
}

async function fetchIncremental(code, name, tencentCode) {
  const existing = getSymbol(code);
  const tc = tencentCode || toTencentCode(code);

  let startDate = '2014-01-01';
  let label = '初始化';
  if (existing && existing.latest_date) {
    const d = new Date(existing.latest_date);
    d.setDate(d.getDate() - 10);
    startDate = d.toISOString().substring(0, 10);
    label = '增量';
  }

  log.info('fetchIncremental: 开始拉取 code=', code, 'name=', name || code, 'mode=', label, 'startDate=', startDate);

  let klines = [];
  try {
    klines = await fetchKlineFromTencent(tc, startDate, '', 2000);
  } catch (e) {
    try {
      klines = await fetchKlineFromSina(tc, 500);
    } catch (e2) {
      updateSymbolMeta(code, name || code, 'index', null);
      return { count: 0, incremental: true, error: e.message };
    }
  }

  if (klines.length > 0) {
    const byDate = new Map();
    for (const k of klines) {
      if (k && k.date && !isNaN(k.close)) byDate.set(k.date, k);
    }
    const deduped = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
    saveKlines(code, deduped);
    updateSymbolMeta(code, name || code, 'index', null);
    return {
      count: deduped.length,
      incremental: true,
      label,
      earliest: deduped[0].date,
      latest: deduped[deduped.length - 1].date,
    };
  }
  updateSymbolMeta(code, name || code, 'index', null);
  log.info('fetchIncremental: 完成 code=', code, 'count=', 0, '(无新数据)');
  return { count: 0, incremental: true, label };
}

async function fetchListWithRetry(symbols, mode = 'full', delayMs = 600) {
  const results = [];
  for (let i = 0; i < symbols.length; i++) {
    const s = symbols[i];
    let lastError = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const fn = (mode === 'incremental') ? fetchIncremental : fetchFullHistory;
        const r = await fn(s.code, s.name, s.tencent);
        results.push({ code: s.code, name: s.name, success: true, ...r });
        log.info(`[${i + 1}/${symbols.length}] ${s.name}(${s.code}) OK, ${r.count || 0}条, ${r.earliest || '?'} ~ ${r.latest || '?'}`);
        break;
      } catch (e) {
        lastError = e;
        log.warn(`[${i + 1}/${symbols.length}] ${s.name}(${s.code}) 重试 ${attempt + 1}: ${e.message}`);
        await new Promise(res => setTimeout(res, delayMs * (attempt + 1)));
      }
    }
    if (lastError && results[results.length - 1]?.code !== s.code) {
      results.push({ code: s.code, name: s.name, success: false, error: lastError.message });
      log.error(`[${i + 1}/${symbols.length}] ${s.name}(${s.code}) 最终失败: ${lastError.message}`);
    }
    await new Promise(res => setTimeout(res, delayMs));
  }
  return results;
}

module.exports = {
  fetchAndStoreKline: fetchFullHistory,
  fetchFullHistory,
  fetchIncremental,
  fetchListWithRetry,
  toTencentCode,
};
