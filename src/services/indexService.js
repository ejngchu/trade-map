/**
 * 指数数据协调服务
 * - 暴露对外的统一 API（供 routes 使用）
 * - 在后台调用 Python 脚本获取并更新数据
 */

const { getOverview, getDetail, recommendBenchmark } = require('./valuationService');
const { getLogger } = require('../../logger');

const log = getLogger('service:index');

module.exports = {
  getOverview,
  getDetail,
  recommendBenchmark,
};
