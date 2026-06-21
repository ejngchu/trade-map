const express = require('express');
const { getLogger } = require('../../logger');

module.exports = function indexListRouter({ symbolService }) {
  const router = express.Router();
  const log = getLogger('routes:index-list');

  router.get('/', (req, res) => {
    try {
      res.json(symbolService.getIndexList());
    } catch (err) {
      log.error('GET /api/index-list: ', err.message || err);
      res.status(500).json({ error: err.message });
    }
  });

  return router;
};
