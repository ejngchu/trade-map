const { execSync } = require('child_process');
const { getLogger } = require('../../logger');

const log = getLogger('sources:lark');

const BASE_TOKEN = 'FlZObdBVNawsG0s9GhHch2xDnAc';
const TRADE_TABLE_ID = 'tblkzlJG97qsMFfK';
const HOLDING_TABLE_ID = 'tblIqUClte8harRW';

/** @type {{ ok: boolean, error: string|null, lastCheck: string|null }} */
let larkStatus = { ok: false, error: null, lastCheck: null };

function checkToken() {
  try {
    const cmd = `lark-cli base +record-list --base-token ${BASE_TOKEN} --table-id ${TRADE_TABLE_ID} --limit 1 --offset 0 --format json`;
    const output = execSync(cmd, { encoding: 'utf-8', maxBuffer: 4 * 1024 * 1024, timeout: 15000 });
    const jsonMatch = output.match(/\{[\s\S]*\}$/);
    const result = jsonMatch ? JSON.parse(jsonMatch[0]) : JSON.parse(output.trim());
    if (result && result.ok) {
      larkStatus = { ok: true, error: null, lastCheck: new Date().toISOString() };
      log.info('飞书认证正常');
      return true;
    } else {
      const err = result?.error?.message || result?.error?.type || '未知错误';
      larkStatus = { ok: false, error: err, lastCheck: new Date().toISOString() };
      log.error('飞书认证失败:', err);
      return false;
    }
  } catch (err) {
    larkStatus = { ok: false, error: err.message, lastCheck: new Date().toISOString() };
    log.error('飞书认证检查失败:', err.message);
    return false;
  }
}

function runLarkCli(args) {
  try {
    const cmd = `lark-cli ${args} --format json`;
    const output = execSync(cmd, {
      encoding: 'utf-8',
      maxBuffer: 100 * 1024 * 1024,
      timeout: 30000,
    });
    const jsonMatch = output.match(/\{[\s\S]*\}$/);
    if (jsonMatch) return JSON.parse(jsonMatch[0]);
    return JSON.parse(output.trim());
  } catch (err) {
    let errMsg = err.message;
    if (err.message.includes('expired') || err.message.includes('token')) {
      errMsg = '飞书授权过期，请重新登录终端';
      larkStatus = { ok: false, error: errMsg, lastCheck: new Date().toISOString() };
    }
    log.error('lark-cli 执行失败:', args, errMsg);
    throw new Error(errMsg);
  }
}

/**
 * 分页获取飞书 Base 记录
 * @param {string} baseToken
 * @param {string} tableId
 * @returns {Array<Record<string, any>>}
 */
function fetchRecords(baseToken, tableId) {
  const allRecords = [];
  let offset = 0;
  const limit = 100;
  let hasMore = true;
  let fields = null;
  let iterations = 0;
  const maxIterations = 50;

  while (hasMore && iterations < maxIterations) {
    iterations++;
    const args = `base +record-list --base-token ${baseToken} --table-id ${tableId} --limit ${limit} --offset ${offset}`;
    const result = runLarkCli(args);
    if (!result || !result.ok || !result.data) break;
    const data = result.data;
    if (!fields) fields = data.fields || [];
    const rows = data.data || [];
    if (rows.length === 0) break;
    rows.forEach((row) => {
      const record = {};
      fields.forEach((fieldName, idx) => { record[fieldName] = row[idx]; });
      allRecords.push(record);
    });
    hasMore = data.has_more || false;
    offset += rows.length;
    if (rows.length < limit) break;
  }
  log.debug('fetchRecords: tableId=', tableId, 'total=', allRecords.length, 'iterations=', iterations);
  return allRecords;
}

function getTradeRecords() {
  return fetchRecords(BASE_TOKEN, TRADE_TABLE_ID);
}

function getHoldingRecords() {
  return fetchRecords(BASE_TOKEN, HOLDING_TABLE_ID);
}

function getLarkStatus() {
  return larkStatus;
}

module.exports = { checkToken, getLarkStatus, getTradeRecords, getHoldingRecords, runLarkCli };
