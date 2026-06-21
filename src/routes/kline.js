const express = require('express');
const { getKlines } = require('../db/repository');
const { normalizePeriod } = require('../schemas/kline');
const { getLogger } = require('../../logger');

module.exports = function klineRouter({ symbolService }) {
  const router = express.Router();
  const log = getLogger('routes:kline');

  router.get('/:code', (req, res) => {
    try {
      const code = decodeURIComponent(req.params.code);
      const period = normalizePeriod(req.query.period || 'day');
      log.info('API: GET /api/kline/', 'code=', code, 'period=', period);
      const result = getKlines(code, period);
      const meta = symbolService.getAll().find(s => s.code === code) || null;
      res.json({
        code, period, meta,
        count: result.length,
        dates: result.map(r => r.date),
        points: result.map(r => [r.date, r.close]),
      });
    } catch (err) {
      log.error('GET /api/kline: ', err.message || err, 'stack=', err.stack);
      res.status(500).json({ error: err.message });
    }
  });

  return router;
};
