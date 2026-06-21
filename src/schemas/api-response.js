/**
 * 统一 API 响应格式约定
 */

/**
 * @template T
 * @param {T} data
 * @param {boolean} [stale=false]
 * @returns {{ ok: true, data: T, stale: boolean }}
 */
function ok(data, stale = false) {
  return { ok: true, data, stale };
}

/**
 * @param {string} error
 * @param {object} [extra]
 * @returns {{ ok: false, error: string }}
 */
function fail(error, extra = {}) {
  return { ok: false, error, ...extra };
}

/**
 * 健康检查响应
 * @typedef {Object} HealthResponse
 * @property {string} status
 * @property {number} uptime
 * @property {object} memory
 * @property {{ symbols: number, klines: number }} db
 * @property {{ ok: boolean, error: string|null }} lark
 */

/**
 * 汇总响应
 * @typedef {Object} SummaryResponse
 * @property {number} totalTrades
 * @property {number} totalCategories
 * @property {number} totalBuy
 * @property {number} totalSell
 * @property {number} totalProfit
 * @property {string[]} categories
 * @property {import('./trade.js').CategoryInfo[]} categoryStats
 * @property {boolean} dataStale
 */

/**
 * 分类详情响应
 * @typedef {Object} CategoryResponse
 * @property {string} category
 * @property {string} indexName
 * @property {string} indexCode
 * @property {object[]} products
 * @property {Trade[]} trades
 * @property {{ dates: string[], points: [string,number][], count: number }} indexData
 * @property {string} indexSource
 * @property {boolean} dataStale
 */

/**
 * K线响应
 * @typedef {Object} KlineResponse
 * @property {string} code
 * @property {string} period
 * @property {object|null} meta
 * @property {number} count
 * @property {string[]} dates
 * @property {[string,number][]} points
 */

module.exports = { ok, fail };
