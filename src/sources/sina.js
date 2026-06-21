const https = require('https');
const { getLogger } = require('../../logger');

const log = getLogger('sources:sina');

function httpsGetJson(url, timeoutMs = 20000, extraHeaders = null) {
  return new Promise((resolve, reject) => {
    const headers = {
      'User-Agent': 'Mozilla/5.0',
      'Accept': 'application/json, text/plain, */*',
      ...extraHeaders,
    };
    const req = https.get(url, { headers, timeout: timeoutMs }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { reject(new Error('JSON: ' + e.message)); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

/**
 * 从新浪财经获取 K线数据
 * @param {string} sinaCode - 新浪格式代码（如 sh000001）
 * @param {number} [maxDays=5000]
 * @returns {Promise<Array>}
 */
async function fetchKline(sinaCode, maxDays = 5000) {
  log.debug('fetchKline (新浪): code=', sinaCode, 'maxDays=', maxDays);
  const url = `https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol=${sinaCode}&scale=240&ma=no&datatype=json&datalen=${maxDays}`;
  const json = await httpsGetJson(url, 20000, { 'Referer': 'https://finance.sina.com.cn' });
  if (!Array.isArray(json) || json.length === 0) {
    throw new Error('新浪无数据: ' + sinaCode);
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

module.exports = { fetchKline };
