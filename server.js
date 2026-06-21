const express = require('express');
const { execSync, spawn } = require('child_process');
const path = require('path');
const cron = require('node-cron');

const { getKlines, getSymbol, getAllSymbols, getSymbolSummary, getDbStats, deleteSymbol } = require('./db');
const { fetchAndStoreKline, fetchIncremental, fetchListWithRetry } = require('./fetcher');
const { getDefaultSymbols, getIndexList } = require('./symbols');
const { getLogger } = require('./logger');
const log = getLogger('server');

function runPythonScript(scriptName, timeoutMs = 15 * 60 * 1000) {
  return new Promise((resolve, reject) => {
    const scriptPath = path.join(__dirname, scriptName);
    const isWindows = process.platform === 'win32';
    const cmd = isWindows ? 'python' : 'python3';
    log.info(`调用 Python: ${cmd} ${scriptPath}`);
    const child = spawn(cmd, [scriptPath], {
      cwd: __dirname,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (data) => {
      const text = data.toString();
      stdout += text;
      if (text.trim()) log.info(text.trim());
    });
    child.stderr.on('data', (data) => {
      const text = data.toString();
      stderr += text;
      if (text.trim()) log.error(text.trim());
    });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`执行超时 (${timeoutMs}ms)`));
    }, timeoutMs);
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout);
      else reject(new Error(`退出码 ${code}: ${stderr || stdout}`));
    });
    child.on('error', (err) => reject(err));
  });
}

const app = express();
const PORT = process.env.PORT || 3080;
const BASE_TOKEN = 'FlZObdBVNawsG0s9GhHch2xDnAc';
const TRADE_TABLE_ID = 'tblkzlJG97qsMFfK';
const HOLDING_TABLE_ID = 'tblIqUClte8harRW';

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function getKlineData(code, period) {
  const rows = getKlines(code, period);
  if (!rows || rows.length === 0) return { dates: [], points: [], count: 0 };
  const dates = rows.map(r => r.date);
  const points = rows.map(r => [r.date, r.close]);
  return { dates, points, count: rows.length };
}

// lark token 状态（全局）
let larkStatus = { ok: false, error: null, lastCheck: null };

// 预检 lark-cli token 有效性
function checkLarkToken() {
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
      log.error('✗ 飞书认证失败:', err);
      return false;
    }
  } catch (err) {
    larkStatus = { ok: false, error: err.message, lastCheck: new Date().toISOString() };
    log.error('✗ 飞书认证检查失败:', err.message);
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
    // 解析错误类型
    let errMsg = err.message;
    if (err.message.includes('expired') || err.message.includes('token')) {
      errMsg = '飞书授权过期，请重新登录终端';
      larkStatus = { ok: false, error: errMsg, lastCheck: new Date().toISOString() };
    }
    log.error('lark-cli 执行失败:', args, errMsg);
    throw new Error(errMsg);
  }
}

function fetchAllRecords(baseToken, tableId) {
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
  return allRecords;
}

function cleanField(value) {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.filter((v) => v !== null && v !== undefined).join(',');
  return value;
}

function classifyTrades(trades, holdings) {
  const codeToCategory = {};
  const codeToName = {};
  const categoryInfo = {};
  holdings.forEach((h) => {
    const code = cleanField(h['代码']);
    const category = cleanField(h['二级组合']) || '未分类';
    const name = cleanField(h['名称']);
    if (code) {
      codeToCategory[code] = category;
      codeToName[code] = name;
      if (!categoryInfo[category]) categoryInfo[category] = { products: {}, count: 0 };
      if (!categoryInfo[category].products[code]) categoryInfo[category].products[code] = { code, name };
      categoryInfo[category].count++;
    }
  });
  const categorizedTrades = trades.map((t) => {
    const code = cleanField(t['代码']);
    const category = codeToCategory[code] || '未分类';
    const name = codeToName[code] || cleanField(t['名称']) || code;
    const direction = cleanField(t['方向']) || '';
    const shares = parseFloat(t['份额']) || 0;
    const amount = parseFloat(t['金额']) || 0;
    const cost = parseFloat(t['成本']) || 0;
    const profit = parseFloat(t['收益']) || 0;
    const returnRate = cleanField(t['收益率']) || '';
    const date = cleanField(t['交易日期']) || '';
    return { code, name, category, date, direction, shares, amount, cost, profit, returnRate };
  });
  if (!categoryInfo['未分类']) categoryInfo['未分类'] = { products: {}, count: 0 };
  return { categories: Object.keys(categoryInfo).sort(), categoryInfo, allTrades: categorizedTrades };
}

let cache = null;
let cacheTime = 0;
let cacheStale = false; // 标记缓存是否过期
const CACHE_TTL = 5 * 60 * 1000;

// 返回 { data, stale } - stale=true 表示返回的是过期缓存
function getData() {
  const now = Date.now();
  if (cache && now - cacheTime < CACHE_TTL) return { data: cache, stale: false };
  try {
    log.info('从飞书 Base 读取数据...');
    const trades = fetchAllRecords(BASE_TOKEN, TRADE_TABLE_ID);
    const holdings = fetchAllRecords(BASE_TOKEN, HOLDING_TABLE_ID);
    log.info(`读取完成: ${trades.length} 条交易记录, ${holdings.length} 条持仓记录`);
    const result = classifyTrades(trades, holdings);
    cache = result;
    cacheTime = now;
    cacheStale = false;
    return { data: result, stale: false };
  } catch (err) {
    // lark 出错时，尝试返回过期缓存（避免服务完全不可用）
    if (cache) {
      log.warn('飞书数据获取失败，使用过期缓存（5分钟前的数据）:', err.message);
      cacheStale = true;
      return { data: cache, stale: true };
    }
    // 连缓存都没有，抛出错误
    log.error('飞书数据获取失败且无缓存:', err.message);
    throw err;
  }
}

function groupTradesByCategory(data) {
  const byCategory = {};
  data.categories.forEach((cat) => { byCategory[cat] = { info: data.categoryInfo[cat], trades: [] }; });
  data.allTrades.forEach((t) => {
    if (!byCategory[t.category]) byCategory[t.category] = { info: { products: {}, count: 0 }, trades: [] };
    byCategory[t.category].trades.push(t);
  });
  Object.values(byCategory).forEach((cat) => {
    cat.trades.sort((a, b) => new Date(a.date) - new Date(b.date));
  });
  return byCategory;
}

app.get('/api/summary', (req, res) => {
  try {
    log.info('API: GET /api/summary');
    const { data, stale } = getData();
    const byCategory = groupTradesByCategory(data);
    const totalBuy = data.allTrades.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
    const totalSell = Math.abs(data.allTrades.filter((t) => t.amount < 0).reduce((s, t) => s + t.amount, 0));
    const totalProfit = data.allTrades.reduce((s, t) => s + t.profit, 0);
    const categoryStats = data.categories.map((cat) => {
      const catData = byCategory[cat];
      const trades = catData.trades;
      const catBuy = trades.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
      const catSell = Math.abs(trades.filter((t) => t.amount < 0).reduce((s, t) => s + t.amount, 0));
      const catProfit = trades.reduce((s, t) => s + t.profit, 0);
      const products = Object.values(catData.info.products);
      return { name: cat, tradeCount: trades.length, totalBuy: parseFloat(catBuy.toFixed(2)), totalSell: parseFloat(catSell.toFixed(2)), totalProfit: parseFloat(catProfit.toFixed(2)), products };
    });
    res.json({
      totalTrades: data.allTrades.length,
      totalCategories: data.categories.length,
      totalBuy: parseFloat(totalBuy.toFixed(2)),
      totalSell: parseFloat(totalSell.toFixed(2)),
      totalProfit: parseFloat(totalProfit.toFixed(2)),
      categories: data.categories,
      categoryStats,
      dataStale: stale,
    });
  } catch (err) {
    log.error('GET /api/summary: ', err.message || err, 'stack=', err.stack);
    res.status(500).json({ error: err.message, larkStatus });
  }
});

app.get('/api/category/:name', async (req, res) => {
  try {
    log.info('API: GET /api/category', 'name=', req.params.name, 'index=', req.query.index);
    const name = decodeURIComponent(req.params.name);
    const indexCode = req.query.index || '1.000300';
    const period = req.query.period || 'day';
    const indexName = (getIndexList().find(i => i.code === indexCode) || {}).name || indexCode;

    const { data, stale } = getData();
    const byCategory = groupTradesByCategory(data);
    const catData = byCategory[name];
    if (!catData) return res.status(404).json({ error: '分类不存在' });

    let indexData;
    let source = 'local';
    try {
      const result = getKlineData(indexCode, period);
      if (result.count === 0) {
        log.info(`本地无 ${indexName} 数据, 从网络拉取...`);
        await fetchAndStoreKline(indexCode, indexName);
        indexData = getKlineData(indexCode, period);
        source = 'fetched';
      } else {
        indexData = result;
      }
    } catch (e) {
      log.error(`拉取/读取 ${indexName} 失败:`, e.message);
      log.error('GET /api/category: ', e.message || e, 'stack=', e.stack);
      return res.status(500).json({ error: '指数数据不可用: ' + e.message });
    }

    const trades = catData.trades;
    const tradePoints = trades.map((t) => {
      const date = t.date.substring(0, 10);
      let closest = indexData.points[0];
      let minDiff = Infinity;
      for (const p of indexData.points) {
        const diff = Math.abs(new Date(p[0]) - new Date(date));
        if (diff < minDiff) { minDiff = diff; closest = p; }
      }
      return { name: t.name, code: t.code, date, direction: t.direction, shares: t.shares, amount: t.amount, cost: t.cost, profit: t.profit, returnRate: t.returnRate, indexValue: closest ? closest[1] : 1000 };
    });

    res.json({
      category: name, indexName, indexCode,
      products: Object.values(catData.info.products),
      trades: tradePoints, indexData, indexSource: source,
      dataStale: stale,
    });
  } catch (err) {
    log.error('GET /api/category: ', err.message || err, 'stack=', err.stack);
    res.status(500).json({ error: err.message, larkStatus });
  }
});

app.get('/api/kline/:code', (req, res) => {
  try {
    log.info('API: GET /api/kline', 'code=', req.params.code, 'period=', req.query.period);
    const code = decodeURIComponent(req.params.code);
    const period = req.query.period || 'day';
    const result = getKlineData(code, period);
    const meta = getSymbol(code);
    res.json({ code, period, meta, count: result.count, dates: result.dates, points: result.points });
  } catch (err) {
    log.error('GET /api/kline: ', err.message || err, 'stack=', err.stack);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/symbol/add', async (req, res) => {
  try {
    log.info('API: POST /api/symbol/add', 'code=', req.body?.code, 'name=', req.body?.name);
    const { code, name, type } = req.body;
    if (!code) return res.status(400).json({ error: 'code 必填' });
    const result = await fetchAndStoreKline(code, name || code);
    res.json({ success: true, code, name, ...result });
  } catch (err) {
    log.error('POST /api/symbol/add: ', err.message || err, 'stack=', err.stack);
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/symbol/:code', (req, res) => {
  try {
    log.info('API: DELETE /api/symbol', 'code=', req.params.code);
    const code = decodeURIComponent(req.params.code);
    deleteSymbol(code);
    res.json({ success: true, code });
  } catch (err) {
    log.error('DELETE /api/symbol: ', err.message || err, 'stack=', err.stack);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/update/incremental', async (req, res) => {
  try {
    log.info('API: POST /api/update/incremental');
    log.info('开始增量更新 (Python)...');
    const output = await runPythonScript('fetch_data_incremental.py');
    const stats = getDbStats();
    res.json({ success: true, totalKlines: stats.totalKlines, totalSymbols: stats.totalSymbols, output });
  } catch (err) {
    log.error('POST /api/update/incremental: ', err.message || err, 'stack=', err.stack);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/update/full', async (req, res) => {
  try {
    log.info('API: POST /api/update/full');
    log.info('开始全量更新 (Python)...');
    const output = await runPythonScript('fetch_data.py');
    const stats = getDbStats();
    res.json({ success: true, totalKlines: stats.totalKlines, totalSymbols: stats.totalSymbols, output });
  } catch (err) {
    log.error('POST /api/update/full: ', err.message || err, 'stack=', err.stack);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/update/rebuild', async (req, res) => {
  try {
    log.info('API: POST /api/update/rebuild');
    log.info('开始重建数据库 (Python akshare)...');
    const output = await runPythonScript('fetch_data.py');
    const stats = getDbStats();
    log.info(`重建完成: 总K线 ${stats.totalKlines} 条, ${stats.totalSymbols} 个标的`);
    res.json({ success: true, totalKlines: stats.totalKlines, totalSymbols: stats.totalSymbols, output });
  } catch (err) {
    log.error('POST /api/update/rebuild: ', err.message || err, 'stack=', err.stack);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/symbols', (req, res) => {
  try {
    const symbols = getAllSymbols();
    res.json(symbols);
  } catch (err) {
    log.error('GET /api/symbols: ', err.message || err, 'stack=', err.stack);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/symbol/:code/summary', (req, res) => {
  try {
    const code = decodeURIComponent(req.params.code);
    const summary = getSymbolSummary(code);
    if (!summary) return res.status(404).json({ error: '标的不存在' });
    res.json(summary);
  } catch (err) {
    log.error('GET /api/symbol/:code/summary: ', err.message || err, 'stack=', err.stack);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/stats', (req, res) => {
  try {
    res.json(getDbStats());
  } catch (err) {
    log.error('GET /api/stats: ', err.message || err, 'stack=', err.stack);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/refresh', (req, res) => {
  log.info('API: GET /api/refresh (强制刷新缓存)');
  cache = null;
  cacheStale = false;
  res.json({ ok: true, message: '缓存已刷新，下次请求将重新拉取飞书数据' });
});

// 手动重新检查飞书认证
app.get('/api/lark/check', (req, res) => {
  const ok = checkLarkToken();
  res.json({ ok, status: larkStatus });
});

// 强制刷新飞书数据（会触发重新拉取）
app.post('/api/lark/refresh', (req, res) => {
  log.info('API: POST /api/lark/refresh');
  cache = null;
  cacheStale = false;
  try {
    const { data, stale } = getData();
    res.json({ ok: true, stale, trades: data.allTrades.length, categories: data.categories.length });
  } catch (err) {
    log.error('POST /api/lark/refresh: ', err.message || err, 'stack=', err.stack);
    res.status(500).json({ ok: false, error: err.message, status: larkStatus });
  }
});

app.get('/api/index-list', (req, res) => {
  res.json(getIndexList());
});

// 健康检查接口
app.get('/api/health', (req, res) => {
  log.debug('API: GET /api/health');
  const dbStats = getDbStats();
  res.json({
    status: 'ok',
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    db: { symbols: dbStats.totalSymbols, klines: dbStats.totalKlines },
    lark: larkStatus,
  });
});

const server = app.listen(PORT, async () => {
  log.info('服务已启动: http://localhost:' + PORT);
  log.info('数据库路径:', path.join(__dirname, 'trade-map.db'));

  const symbols = getAllSymbols();
  if (symbols.length === 0) {
    log.info('本地数据库为空, 开始首次拉取指数数据...');
    try {
      await runPythonScript('fetch_data.py');
      log.info('首次初始化完成');
    } catch (e) {
      log.error('首次初始化失败, 降级到 Node 拉取:', e.message);
      const defaults = getDefaultSymbols();
      const results = await fetchListWithRetry(defaults, 'full', 800);
      log.info(`降级拉取完成: ${results.filter(r => r.success).length}/${results.length}`);
    }
  } else {
    log.info(`本地数据库已就绪, 当前 ${symbols.length} 个标的`);
    const stats = getDbStats();
    log.info(`K线总数: ${stats.totalKlines} 条`);
  }

  // 启动时预热缓存，并检查飞书认证
  log.info('--- 启动状态检查 ---');
  checkLarkToken();
  try {
    log.info('预热数据缓存...');
    getData();
    log.info('缓存预热成功');
  } catch (e) {
    if (cache) {
      log.warn('飞书连接失败，但有历史缓存可用');
    } else {
      log.error('飞书连接失败且无历史缓存，请检查 lark-cli 授权');
    }
  }
  log.info('--- 启动完成 ---');
});

cron.schedule('0 19 * * 1-5', async () => {
  log.info(`[定时任务 ${new Date().toLocaleString('zh-CN')}] 开始每日增量更新...`);
  try {
    await runPythonScript('fetch_data_incremental.py');
    log.info('[定时任务] 完成');
  } catch (err) {
    log.error('[定时任务] 失败, 降级到 Node 拉取:', err.message);
    try {
      const symbols = getAllSymbols();
      const updateList = symbols.map(s => ({ code: s.code, name: s.name, type: s.type, index_code: s.index_code, fqt: 0 }));
      await fetchListWithRetry(updateList, 'incremental', 500);
    } catch (e2) {
      log.error('[定时任务] 降级方案也失败:', e2.message);
    }
  }
}, { scheduled: true, timezone: 'Asia/Shanghai' });

process.on('SIGINT', () => {
  log.info('正在关闭服务...');
  server.close(() => process.exit(0));
});
