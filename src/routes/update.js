const express = require('express');
const { getLogger } = require('../../logger');

module.exports = function updateRouter({ klineService, symbolService, runPythonScript }) {
  const router = express.Router();
  const log = getLogger('routes:update');

  router.post('/incremental', async (req, res) => {
    try {
      log.info('API: POST /api/update/incremental');
      log.info('开始增量更新 (Python)...');
      const output = await runPythonScript('fetch_data_incremental.py');
      const { getDbStats } = require('../db/repository');
      res.json({ success: true, ...getDbStats(), output });
    } catch (err) {
      log.error('POST /api/update/incremental: ', err.message || err, 'stack=', err.stack);
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/full', async (req, res) => {
    try {
      log.info('API: POST /api/update/full');
      log.info('开始全量更新 (Python)...');
      const output = await runPythonScript('fetch_data.py');
      const { getDbStats } = require('../db/repository');
      res.json({ success: true, ...getDbStats(), output });
    } catch (err) {
      log.error('POST /api/update/full: ', err.message || err, 'stack=', err.stack);
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/rebuild', async (req, res) => {
    try {
      log.info('API: POST /api/update/rebuild');
      log.info('开始重建数据库 (Python akshare)...');
      const output = await runPythonScript('fetch_data.py');
      const { getDbStats } = require('../db/repository');
      log.info(`重建完成: 总K线 ${getDbStats().totalKlines} 条`);
      res.json({ success: true, ...getDbStats(), output });
    } catch (err) {
      log.error('POST /api/update/rebuild: ', err.message || err, 'stack=', err.stack);
      res.status(500).json({ error: err.message });
    }
  });

  return router;
};
