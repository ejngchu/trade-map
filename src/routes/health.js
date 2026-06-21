const express = require('express');
const { getLogger } = require('../../logger');

module.exports = function healthRouter({ tradeService }) {
  const router = express.Router();
  const log = getLogger('routes:health');

  router.get('/health', (req, res) => {
    try {
      log.debug('API: GET /api/health');
      const { getDbStats } = require('../db/repository');
      const dbStats = getDbStats();
      res.json({
        status: 'ok',
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        db: { symbols: dbStats.totalSymbols, klines: dbStats.totalKlines },
        lark: tradeService.getLarkStatusInfo(),
      });
    } catch (err) {
      log.error('GET /api/health: ', err.message || err);
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/stats', (req, res) => {
    try {
      const { getDbStats } = require('../db/repository');
      res.json(getDbStats());
    } catch (err) {
      log.error('GET /api/stats: ', err.message || err);
      res.status(500).json({ error: err.message });
    }
  });

  return router;
};
