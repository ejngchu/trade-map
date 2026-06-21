const express = require('express');
const { getLogger } = require('../../logger');
const { getKlines } = require('../db/repository');
const { normalizePeriod } = require('../schemas/kline');
const { getLogger: getSrcLogger } = require('../../logger');

module.exports = function categoryRouter({ tradeService, symbolService }) {
  const router = express.Router();
  const log = getLogger('routes:category');

  router.get('/:name', async (req, res) => {
    try {
      const name = decodeURIComponent(req.params.name);
      const indexCode = req.query.index || '1.000300';
      const period = normalizePeriod(req.query.period || 'day');
      const indexName = (symbolService.getIndexList().find(i => i.code === indexCode) || {}).name || indexCode;

      log.info('API: GET /api/category/', 'name=', name, 'index=', indexCode, 'period=', period);

      const catData = tradeService.getCategoryData(name, indexCode, period);
      if (!catData) return res.status(404).json({ error: '分类不存在' });

      // 读取指数 K线
      let indexData;
      let source = 'local';
      const klineService = req.app.locals.klineService; // 挂载在 app.locals
      try {
        const result = getKlines(indexCode, period);
        if (!result || result.length === 0) {
          log.info('本地无', indexName, '数据, 从网络拉取...');
          if (klineService) {
            await klineService.fetchAndStoreFullHistory(indexCode, indexName);
            indexData = getKlines(indexCode, period);
            source = 'fetched';
          } else {
            return res.status(500).json({ error: 'K线服务未初始化' });
          }
        } else {
          indexData = result;
        }
      } catch (e) {
        log.error('拉取/读取', indexName, '失败:', e.message);
        return res.status(500).json({ error: '指数数据不可用: ' + e.message });
      }

      // 交易点位对齐到指数
      const indexPoints = indexData.map(r => [r.date, r.close]);
      const dates = indexData.map(r => r.date);
      const tradePoints = catData.trades.map((t) => {
        const date = t.date.substring(0, 10);
        let closest = indexPoints[0];
        let minDiff = Infinity;
        for (const p of indexPoints) {
          const diff = Math.abs(new Date(p[0]) - new Date(date));
          if (diff < minDiff) { minDiff = diff; closest = p; }
        }
        return {
          name: t.name, code: t.code, date,
          direction: t.direction, shares: t.shares, amount: t.amount,
          cost: t.cost, profit: t.profit, returnRate: t.returnRate,
          indexValue: closest ? closest[1] : 1000
        };
      });

      res.json({
        category: name, indexName, indexCode, period,
        products: catData.products,
        trades: tradePoints,
        indexData: { dates, points: indexPoints, count: indexData.length },
        indexSource: source,
        dataStale: catData.dataStale,
      });
    } catch (err) {
      log.error('GET /api/category/:name: ', err.message || err, 'stack=', err.stack);
      res.status(500).json({ error: err.message });
    }
  });

  return router;
};
