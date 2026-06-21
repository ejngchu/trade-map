const express = require('express');
const { getLogger } = require('../../logger');

module.exports = function summaryRouter({ tradeService }) {
  const router = express.Router();
  const log = getLogger('routes:summary');

  router.get('/', (req, res) => {
    try {
      log.info('API: GET /api/summary');
      const summary = tradeService.getSummary();
      res.json(summary);
    } catch (err) {
      log.error('GET /api/summary: ', err.message || err, 'stack=', err.stack);
      res.status(500).json({ error: err.message });
    }
  });

  return router;
};
