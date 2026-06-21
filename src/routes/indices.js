/**
 * 估值总览路由
 * GET /api/indices
 */

const express = require('express');
const { getOverview } = require('../services/valuationService');
const { getLogger } = require('../../logger');

module.exports = function indicesRouter() {
  const log = getLogger('route:indices');
  const router = express.Router();

  router.get('/', (req, res) => {
    try {
      const category = req.query.category || null;
      const sortBy = req.query.sort || null;
      const order = req.query.order || 'asc';
      const data = getOverview({ category, sortBy, order });
      res.json({
        ok: true,
        data,
        count: data.length,
        generatedAt: new Date().toISOString(),
      });
    } catch (e) {
      log.error('GET /api/indices 失败:', e.message);
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  return router;
};
