const https = require('https');
const { getLogger } = require('../../logger');

const log = getLogger('sources:tencent');

function httpsGetJson(url, timeoutMs = 20000, extraHeaders = null) {
  return new Promise((resolve, reject) => {
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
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

/** 将内部 code 格式转为腾讯 code 格式 */
function toTencentCode(code) {
  if (code.startsWith('11.')) return 'sh' + code.substring(3);
  if (code.startsWith('1.')) return 'sh' + code.substring(2);
  if (code.startsWith('0.')) return 'sz' + code.substring(2);
  return code;
}

/**
 * 从腾讯财经获取 K线数据
 * @param {string} tencentCode - 腾讯格式代码，如 'sh000001'
 * @param {string} start - 开始日期 "YYYY-MM-DD"
 * @param {string} end - 结束日期 "YYYY-MM-DD"
 * @param {number} [count=2000]
 * @returns {Promise<Array<{date:string,open:number,high:number,low:number,close:number,volume:number}>>}
 */
async function fetchKline(tencentCode, start, end, count = 2000) {
  log.debug('fetchKline (腾讯): code=', tencentCode, 'start=', start, 'end=', end);
  const url = `https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${tencentCode},day,${start || ''},${end || ''},${count},qfq`;
  const json = await httpsGetJson(url, 20000, { 'Referer': 'https://stock.qq.com/' });
  if (!json || json.code !== 0 || !json.data) {
    throw new Error('腾讯API异常: code=' + (json ? json.code : 'null'));
  }
  const stockData = json.data[tencentCode];
  if (!stockData || !Array.isArray(stockData.day) || stockData.day.length === 0) {
    throw new Error('腾讯无数据: ' + tencentCode);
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

module.exports = { fetchKline, toTencentCode };
