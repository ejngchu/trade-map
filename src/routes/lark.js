const express = require('express');
const { getLogger } = require('../../logger');

module.exports = function larkRouter({ tradeService, larkSource }) {
  const router = express.Router();
  const log = getLogger('routes:lark');

  router.get('/check', (req, res) => {
    try {
      log.info('API: GET /api/lark/check');
      const ok = larkSource.checkToken();
      res.json({ ok, status: larkSource.getLarkStatus() });
    } catch (err) {
      log.error('GET /api/lark/check: ', err.message || err);
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/refresh', (req, res) => {
    try {
      log.info('API: POST /api/lark/refresh');
      tradeService.refreshCache();
      const { data, stale } = tradeService.getTradeData({ forceRefresh: true });
      res.json({ ok: true, stale, trades: data.allTrades.length, categories: data.categories.length });
    } catch (err) {
      log.error('POST /api/lark/refresh: ', err.message || err, 'stack=', err.stack);
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  return router;
};

// 独立导出 /api/refresh（不属于 lark 路由但与缓存相关）
module.exports.refreshRouter = function refreshRouter({ tradeService }) {
  const router = express.Router();
  const log = getLogger('routes:refresh');
  router.get('/', (req, res) => {
    log.info('API: GET /api/refresh (强制刷新缓存)');
    tradeService.refreshCache();
    res.json({ ok: true, message: '缓存已刷新' });
  });
  return router;
};
