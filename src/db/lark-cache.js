const { getDb, initSchema, getStmts } = require('./index');
const { getLogger } = require('../../logger');

const log = getLogger('db:lark-cache');

// 确保 schema 已初始化
initSchema();

/**
 * 保存飞书数据到持久化缓存
 * @param {string} key - 缓存键，如 'trades'、'holdings'
 * @param {any} data - 要缓存的数据（会被 JSON 序列化）
 * @returns {boolean} 是否写入成功
 */
function saveLarkCache(key, data) {
  try {
    const stmts = getStmts();
    stmts.insertLarkCache.run(key, JSON.stringify(data), new Date().toISOString());
    log.debug('saveLarkCache: key=', key, 'size=', JSON.stringify(data).length, 'bytes');
    return true;
  } catch (e) {
    log.error('saveLarkCache: 写入失败 key=', key, 'error=', e);
    return false;
  }
}

/**
 * 获取飞书数据缓存
 * @param {string} key - 缓存键
 * @param {number} [maxAgeMs=5*60*1000] - 最大存活时间（毫秒），默认5分钟
 * @returns {{ data: any, age: number } | null} 命中返回 { data, age }，过期或不存在返回 null
 */
function getLarkCache(key, maxAgeMs = 5 * 60 * 1000) {
  try {
    const stmts = getStmts();
    const row = stmts.selectLarkCache.get(key);
    if (!row) {
      log.debug('getLarkCache: 未命中 key=', key);
      return null;
    }
    const age = Date.now() - new Date(row.updated_at).getTime();
    if (age > maxAgeMs) {
      log.debug('getLarkCache: 已过期 key=', key, 'age=', Math.round(age / 1000), 's', 'maxAge=', Math.round(maxAgeMs / 1000), 's');
      return null;
    }
    log.debug('getLarkCache: 命中 key=', key, 'age=', Math.round(age / 1000), 's');
    return { data: JSON.parse(row.data), age };
  } catch (e) {
    log.error('getLarkCache: 读取失败 key=', key, 'error=', e);
    return null;
  }
}

/**
 * 使缓存失效
 * @param {string} key - 缓存键
 */
function invalidateLarkCache(key) {
  try {
    const stmts = getStmts();
    stmts.deleteLarkCache.run(key);
    log.debug('invalidateLarkCache: key=', key);
  } catch (e) {
    log.error('invalidateLarkCache: 删除失败 key=', key, 'error=', e);
  }
}

module.exports = { saveLarkCache, getLarkCache, invalidateLarkCache };
