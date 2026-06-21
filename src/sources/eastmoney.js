/**
 * 东方财富 push2 API 指数 K线适配器
 * - 东财: push2.eastmoney.com/api/qt/stock/kline/get
 * - 相比新浪/腾讯, 东财的指数数据更稳定可靠
 *
 * 示例请求:
 *   https://push2.eastmoney.com/api/qt/stock/kline/get?secid=1.000300&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61&klt=101&fqt=0&beg=20000101&end=20300101
 *   secid: 市场.代码 (1=沪市指数, 0=深市指数, 11=科创)
 *   klt: 101=日K, 102=周K, 103=月K
 *   fqt: 0=不复权
 */

const https = require('https');
const http = require('http');
const { getLogger } = require('../../logger');

const log = getLogger('source:eastmoney');

const EASTMONEY_BASE = 'https://push2.eastmoney.com/api/qt/stock/kline/get';
const PERIOD_MAP = {
  day: 101,
  week: 102,
  month: 103,
};

function _buildDateRange(limit) {
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  const endStr = `${yyyy}${mm}${dd}`;

  const startDate = new Date(today);
  startDate.setDate(startDate.getDate() - (limit || 5000));
  const y2 = startDate.getFullYear();
  const m2 = String(startDate.getMonth() + 1).padStart(2, '0');
  const d2 = String(startDate.getDate()).padStart(2, '0');
  const startStr = `${y2}${m2}${d2}`;
  return { startStr, endStr };
}

function _httpGet(url) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const client = parsed.protocol === 'https:' ? https : http;
    const req = client.request({
      hostname: parsed.hostname,
      path: parsed.pathname + parsed.search,
      method: 'GET',
      timeout: 15000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': 'https://quote.eastmoney.com/',
      },
    }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch (e) {
          reject(new Error('JSON parse failed: ' + e.message));
        }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('Request timeout'));
    });
    req.end();
  });
}

/**
 * 从东方财富获取指数 K线
 * @param {string} code - 指数代码（如 "1.000300"）
 * @param {Object} options - { period: 'day'|'week'|'month', limit: 5000 }
 * @returns {Promise<Array<{date:string,open:number,high:number,low:number,close:number,volume:number}>>}
 */
async function fetchKline(code, options = {}) {
  const period = options.period || 'day';
  const limit = options.limit || 5000;
  const klt = PERIOD_MAP[period] || 101;
  const { startStr, endStr } = _buildDateRange(limit);

  const url = `${EASTMONEY_BASE}?secid=${encodeURIComponent(code)}`
    + `&fields1=f1,f2,f3,f4,f5,f6`
    + `&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61`
    + `&klt=${klt}&fqt=0&beg=${startStr}&end=${endStr}`;

  log.debug(`[eastmoney] 请求 ${code} (period=${period})`);
  const data = await _httpGet(url);

  if (!data || !data.data || !data.data.klines || data.data.klines.length === 0) {
    log.warn(`[eastmoney] 无数据: ${code}`);
    return [];
  }

  // klines 格式: ["2024-01-02,1234.56,1250.00,1220.00,1245.00,12345678,1.23,..."]
  // fields2 含义: f51=日期, f52=开盘, f53=收盘, f54=最高, f55=最低, f56=成交量, f57=成交额, f58=振幅, f59=涨跌幅, f60=涨跌额, f61=换手率
  const rows = data.data.klines;
  const result = [];
  for (const row of rows) {
    const parts = String(row).split(',');
    if (parts.length < 7) continue;
    const [date, open, close, high, low, volume] = parts;
    result.push({
      date,
      open: parseFloat(open),
      high: parseFloat(high),
      low: parseFloat(low),
      close: parseFloat(close),
      volume: parseFloat(volume),
    });
  }

  log.info(`[eastmoney] ${code} 获取 ${result.length} 条 K线 (${period})`);
  return result;
}

/**
 * 判断一个代码是否能被东财识别（简单校验：格式是否匹配）
 */
function supports(code) {
  if (!code) return false;
  // 东财 secid 格式: 市场.6位数字 (1=沪市, 0=深市, 9/11=中证, 2=北交)
  return /^[0-9]+\.[0-9]{6}$/.test(code);
}

module.exports = {
  fetchKline,
  supports,
};
