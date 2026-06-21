const express = require('express');
const { getLogger } = require('../../logger');

module.exports = function symbolsRouter({ symbolService, klineService }) {
  const router = express.Router();
  const log = getLogger('routes:symbols');

  router.get('/', (req, res) => {
    try {
      const symbols = symbolService.getAll();
      res.json(symbols);
    } catch (err) {
      log.error('GET /api/symbols: ', err.message || err, 'stack=', err.stack);
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/add', async (req, res) => {
    try {
      const { code, name, type } = req.body;
      log.info('API: POST /api/symbol/add', 'code=', code, 'name=', name);
      if (!code) return res.status(400).json({ error: 'code 必填' });
      const result = await klineService.fetchAndStoreFullHistory(code, name || code);
      res.json({ success: true, code, name, ...result });
    } catch (err) {
      log.error('POST /api/symbol/add: ', err.message || err, 'stack=', err.stack);
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/:code/summary', (req, res) => {
    try {
      const { getSymbolSummary } = require('../db/repository');
      const code = decodeURIComponent(req.params.code);
      const summary = getSymbolSummary(code);
      if (!summary) return res.status(404).json({ error: '标的不存在' });
      res.json(summary);
    } catch (err) {
      log.error('GET /api/symbol/:code/summary: ', err.message || err, 'stack=', err.stack);
      res.status(500).json({ error: err.message });
    }
  });

  router.delete('/:code', (req, res) => {
    try {
      const code = decodeURIComponent(req.params.code);
      log.info('API: DELETE /api/symbol/', 'code=', code);
      symbolService.remove(code);
      res.json({ success: true, code });
    } catch (err) {
      log.error('DELETE /api/symbol: ', err.message || err, 'stack=', err.stack);
      res.status(500).json({ error: err.message });
    }
  });

  return router;
};
