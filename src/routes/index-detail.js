/**
 * 指数详情路由
 * GET /api/index/:code
 */

const express = require('express');
const { getDetail, recommendBenchmark } = require('../services/valuationService');
const { getLogger } = require('../../logger');

module.exports = function indexDetailRouter() {
  const log = getLogger('route:index-detail');
  const router = express.Router();

  router.get('/:code', (req, res) => {
    try {
      const code = req.params.code;
      const period = req.query.period || 'day';
      const detail = getDetail(code, period);
      if (!detail) {
        return res.status(404).json({ ok: false, error: `未找到指数: ${code}` });
      }
      res.json({
        ok: true,
        data: detail,
      });
    } catch (e) {
      log.error(`GET /api/index/${req.params.code} 失败:`, e.message);
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  /**
   * 获取推荐的对比指数（根据分类）
   * GET /api/recommend-benchmark?category=宽基&subCategory=大盘
   */
  router.get('/recommend-benchmark', (req, res) => {
    try {
      const { category, subCategory } = req.query;
      const bench = recommendBenchmark(category, subCategory);
      res.json({ ok: true, data: bench });
    } catch (e) {
      log.error('GET /api/recommend-benchmark 失败:', e.message);
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  return router;
};
