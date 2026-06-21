/**
 * K线数据结构约定（扩展版，兼容架构优化计划）
 * @typedef {Object} Kline
 * @property {string} date     - "YYYY-MM-DD"
 * @property {number} open
 * @property {number} high
 * @property {number} low
 * @property {number} close
 * @property {number|null} volume
 * @property {number|null} pe    - 市盈率（估值数据独有，可能为 null）
 * @property {number|null} pb    - 市净率（估值数据独有，可能为 null）
 * @property {number|null} dyr   - 股息率%（估值数据独有，可能为 null）
 * @property {string} [period]  - "day" | "week" | "month"
 */

const PERIOD_VALUES = ['day', 'daily', 'week', 'weekly', 'month', 'monthly'];

function isValidPeriod(period) {
  return PERIOD_VALUES.includes(period);
}

function isValidKline(k) {
  return (
    k &&
    typeof k.date === 'string' &&
    k.date.match(/^\d{4}-\d{2}-\d{2}$/) &&
    typeof k.open === 'number' &&
    typeof k.high === 'number' &&
    typeof k.low === 'number' &&
    typeof k.close === 'number'
  );
}

function hasValuation(k) {
  return k && (k.pe !== null && k.pe !== undefined
    || k.pb !== null && k.pb !== undefined
    || k.dyr !== null && k.dyr !== undefined);
}

function normalizePeriod(period) {
  if (!period || period === 'day' || period === 'daily') return 'day';
  if (period === 'week' || period === 'weekly') return 'week';
  if (period === 'month' || period === 'monthly') return 'month';
  return 'day';
}

/**
 * 从日线数据聚合为指定周期的 K线（不聚合估值字段）
 * @param {Kline[]} dailyRows - 日线数据（已按日期升序）
 * @param {'week'|'month'} period
 * @returns {Kline[]}
 */
function aggregateDailyToPeriod(dailyRows, period) {
  const result = [];
  let bucket = null;
  const bucketKey = (dateStr) => {
    const d = new Date(dateStr);
    if (period === 'month') return dateStr.substring(0, 7) + '-01';
    const tmp = new Date(d);
    const day = tmp.getDay() || 7;
    tmp.setDate(tmp.getDate() + (7 - day));
    return tmp.toISOString().substring(0, 10);
  };
  for (const row of dailyRows) {
    const key = bucketKey(row.date);
    if (!bucket || bucket.key !== key) {
      if (bucket) {
        result.push({
          date: bucket.key,
          open: bucket.open,
          high: bucket.high,
          low: bucket.low,
          close: bucket.close,
          volume: bucket.volume,
          // 估值字段不聚合（日线独有，周/月线不预存估值）
          pe: null,
          pb: null,
          dyr: null,
        });
      }
      bucket = {
        key,
        open: row.open,
        high: row.high,
        low: row.low,
        close: row.close,
        volume: row.volume || 0,
      };
    } else {
      bucket.high = Math.max(bucket.high, row.high);
      bucket.low = Math.min(bucket.low, row.low);
      bucket.close = row.close;
      bucket.volume = (bucket.volume || 0) + (row.volume || 0);
    }
  }
  if (bucket) {
    result.push({
      date: bucket.key,
      open: bucket.open,
      high: bucket.high,
      low: bucket.low,
      close: bucket.close,
      volume: bucket.volume,
      pe: null,
      pb: null,
      dyr: null,
    });
  }
  return result;
}

module.exports = {
  isValidKline,
  hasValuation,
  isValidPeriod,
  normalizePeriod,
  aggregateDailyToPeriod,
};
