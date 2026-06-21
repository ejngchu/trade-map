/**
 * 交易记录数据结构约定
 * @typedef {Object} Trade
 * @property {string} code
 * @property {string} name
 * @property {string} category
 * @property {string} date - "YYYY-MM-DD"
 * @property {string} direction
 * @property {number} shares
 * @property {number} amount - 正为买入，负为卖出
 * @property {number} cost
 * @property {number|null} profit
 * @property {string|null} returnRate
 */

/**
 * 持仓/产品数据结构约定
 * @typedef {Object} Holding
 * @property {string} code
 * @property {string} name
 * @property {string} category
 */

/**
 * 分类汇总信息
 * @typedef {Object} CategoryInfo
 * @property {string} name
 * @property {number} tradeCount
 * @property {number} totalBuy
 * @property {number} totalSell
 * @property {number} totalProfit
 * @property {object[]} products
 */

function isValidTrade(t) {
  return (
    t &&
    typeof t.code === 'string' &&
    typeof t.date === 'string' &&
    typeof t.amount === 'number'
  );
}

function normalizeTrade(raw) {
  const code = String(raw.code || '');
  const name = String(raw.name || '');
  const category = String(raw.category || '未分类');
  const date = String(raw.date || '').substring(0, 10);
  const direction = String(raw.direction || '');
  const shares = parseFloat(raw.shares) || 0;
  const amount = parseFloat(raw.amount) || 0;
  const cost = parseFloat(raw.cost) || 0;
  const profit = raw.profit != null ? parseFloat(raw.profit) : null;
  const returnRate = raw.returnRate != null ? String(raw.returnRate) : null;
  return { code, name, category, date, direction, shares, amount, cost, profit, returnRate };
}

module.exports = { isValidTrade, normalizeTrade };
