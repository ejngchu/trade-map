/**
 * trade-map 交易可视化工具
 * 分层架构入口文件
 *
 * 职责：
 *   - 加载配置
 *   - 注册中间件
 *   - 注册所有路由
 *   - 启动定时任务
 *   - 启动预热流程
 *   - 监听端口 + 优雅关闭
 */
const express = require('express');
const { spawn } = require('child_process');
const path = require('path');
const cron = require('node-cron');
const compression = require('compression');
const { getLogger } = require('./logger');

// ——— 日志 ———
const log = getLogger('server');

// ——— 核心模块（各层入口）———
const { initSchema } = require('./src/db/index');
const { getDbStats } = require('./src/db/repository');
const { getAllSymbols } = require('./src/db/repository');
const larkSource = require('./src/sources/lark');
const tradeService = require('./src/services/tradeService');
const klineService = require('./src/services/klineService');
const symbolService = require('./src/services/symbolService');

// ——— 路由工厂 ———
const summaryRouter = require('./src/routes/summary');
const categoryRouter = require('./src/routes/category');
const klineRouter = require('./src/routes/kline');
const symbolsRouter = require('./src/routes/symbols');
const updateRouter = require('./src/routes/update');
const larkRouter = require('./src/routes/lark');
const refreshRouter = larkRouter.refreshRouter;
const indexListRouter = require('./src/routes/index-list');
const healthRouter = require('./src/routes/health');
const indicesRouter = require('./src/routes/indices');        // 指数估值总览
const indexDetailRouter = require('./src/routes/index-detail'); // 指数详情（含估值带）

// ——— 配置 ———
const PORT = process.env.PORT || 3080;

// ——— Python 脚本执行 ———
function runPythonScript(scriptName, ...extraArgs) {
  const timeoutMs = extraArgs.length > 0 && typeof extraArgs[extraArgs.length - 1] === 'number'
    ? extraArgs.pop()
    : 15 * 60 * 1000;
  return new Promise((resolve, reject) => {
    const scriptPath = path.join(__dirname, scriptName);
    const isWindows = process.platform === 'win32';
    const cmd = isWindows ? 'python' : 'python3';
    const args = [scriptPath, ...extraArgs];
    log.info('调用 Python:', cmd, args.join(' '));
    const child = spawn(cmd, args, {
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

// ——— Express App ———
const app = express();

// 中间件
app.use(express.json());
app.use(compression());

// 静态资源 + 长期缓存头
app.use(express.static(path.join(__dirname, 'public'), {
  maxAge: '1d',
  etag: true,
}));

// API 响应缓存头
app.get('/api/kline/:code', (req, res, next) => {
  res.set('Cache-Control', 'public, max-age=3600');
  next();
});
app.get('/api/summary', (req, res, next) => {
  res.set('Cache-Control', 'private, max-age=60');
  next();
});
app.get('/api/index-list', (req, res, next) => {
  res.set('Cache-Control', 'public, max-age=86400');
  next();
});

// ——— 挂载 service（供 category 路由使用）———
app.locals.klineService = klineService;

// ——— 注册路由 ———
const serviceDeps = { tradeService, klineService, symbolService, larkSource, runPythonScript };

app.use('/api/summary', summaryRouter(serviceDeps));
app.use('/api/category', categoryRouter(serviceDeps));
app.use('/api/kline', klineRouter(serviceDeps));
app.use('/api/symbols', symbolsRouter(serviceDeps));
app.use('/api/symbol', symbolsRouter(serviceDeps));
app.use('/api/update', updateRouter(serviceDeps));
app.use('/api/lark', larkRouter(serviceDeps));
app.use('/api/refresh', refreshRouter(serviceDeps));
app.use('/api/index-list', indexListRouter(serviceDeps));
app.use('/api/indices', indicesRouter(serviceDeps));
app.use('/api/index', indexDetailRouter(serviceDeps));
app.use('/api', healthRouter(serviceDeps));

// ——— 启动函数 ———
async function bootstrap() {
  // 初始化数据库（扩展支持 pe/pb/dyr, index_meta, index_stats）
  initSchema();

  // 检查现有数据
  const symbols = getAllSymbols();
  if (symbols.length === 0) {
    log.info('本地数据库为空, 开始首次拉取指数数据 (K线 + 估值)...');
    try {
      await runPythonScript('fetch_main.py', '--mode', 'full');
      log.info('首次初始化完成 (含统计指标');
    } catch (e) {
      log.error('首次初始化失败, 降级到 Node 拉取:', e.message);
      const defaults = symbolService.getDefaultSymbols();
      const results = await klineService.fetchListWithRetry(defaults, 'full', 800);
      log.info(`降级拉取完成: ${results.filter(r => r.success).length}/${results.length}`);
    }
  } else {
    log.info(`本地数据库已就绪, 当前 ${symbols.length} 个标的`);
    const stats = getDbStats();
    log.info(`K线总数: ${stats.totalKlines} 条`);
    if (stats.totalMeta) log.info(`指数元数据: ${stats.totalMeta} 条`);
  }

  // 启动时预热缓存，检查飞书认证
  log.info('--- 启动状态检查 ---');
  log.info('💰 指数估值总览: http://localhost:' + PORT + '/indices.html');
  larkSource.checkToken();
  try {
    log.info('预热飞书缓存...');
    tradeService.getTradeData();
    log.info('缓存预热成功');
  } catch (e) {
    const staleData = tradeService.getTradeData();
    if (staleData.data) {
      log.warn('飞书连接失败，但有历史缓存可用');
    } else {
      log.error('飞书连接失败且无历史缓存，请检查 lark-cli 授权');
    }
  }
  log.info('--- 启动完成 ---');
}

// ——— 启动服务器 ———
const server = app.listen(PORT, async () => {
  log.info('服务已启动: http://localhost:' + PORT);
  await bootstrap();
});

// ——— 定时任务：每个交易日 19:00 增量更新（含估值 + 统计指标）———
cron.schedule('0 19 * * 1-5', async () => {
  log.info(`[定时任务 ${new Date().toLocaleString('zh-CN')}] 开始每日增量更新 (K线 + 估值 + 统计)...`);
  try {
    await runPythonScript('fetch_main.py', '--mode', 'pipeline');
    log.info('[定时任务] pipeline 完成');
  } catch (err) {
    log.error('[定时任务] 失败, 降级到 Node 拉取:', err.message);
    try {
      const symbols = getAllSymbols();
      const updateList = symbols.map(s => ({
        code: s.code,
        name: s.name,
        type: s.type,
        index_code: s.index_code,
      }));
      await klineService.fetchListWithRetry(updateList, 'incremental', 500);
    } catch (e2) {
      log.error('[定时任务] 降级方案也失败:', e2.message);
    }
  }
}, { scheduled: true, timezone: 'Asia/Shanghai' });

// ——— 优雅关闭 ———
process.on('SIGINT', () => {
  log.info('正在关闭服务...');
  server.close(() => {
    log.info('服务已关闭');
    process.exit(0);
  });
});

module.exports = app;
