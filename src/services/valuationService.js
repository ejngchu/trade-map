/**
 * 估值服务：结合 index_meta + klines + index_stats，返回估值总览数据。
 * 核心调用方: src/routes/indices.js
 */

const {
  getKlinesWithValuation,
  getLatestKline,
  listAllIndexMeta,
  getIndexStats,
} = require('../db/repository');
const { computeSignal, signalToLabel, signalToEmoji } = require('../schemas/valuation');
const { getLogger } = require('../../logger');

const log = getLogger('service:valuation');

/**
 * 计算单个指数的估值快照
 */
function buildValuationSnapshot(meta) {
  const snap = {
    code: meta.code,
    name: meta.name,
    category: meta.category,
    subCategory: meta.sub_category,
    publisher: meta.publisher,
    hasValuation: !!meta.has_valuation,
    recommendedBenchmark: !!meta.recommended_benchmark,
    latestClose: null,
    latestDate: null,
    dailyChangePct: null,
    pe: null, pb: null, dyr: null,
    pePercentile5y: null, pbPercentile5y: null,
    pePercentileAll: null, pbPercentileAll: null,
    signal: 'UNKNOWN',
    signalLabel: '-',
    signalEmoji: '⚪',
    ma20: null, ma60: null, ma120: null, ma250: null,
    priceBands: { p30: null, p50: null, p70: null, p90: null },
    updatedAt: meta.updated_at || null,
  };

  // 1. 最新 K 线 + 涨跌
  const latestInfo = getLatestKline(meta.code);
  if (latestInfo) {
    const { latest, previous } = latestInfo;
    if (latest) {
      snap.latestClose = latest.close;
      snap.latestDate = latest.date;
      snap.pe = latest.pe;
      snap.pb = latest.pb;
      snap.dyr = latest.dyr;
      if (previous && previous.close) {
        snap.dailyChangePct = Number(
          ((latest.close - previous.close) / previous.close * 100).toFixed(2)
        );
      }
    }
  }

  // 2. 预计算统计（若存在）
  const stats = getIndexStats(meta.code);
  if (stats) {
    snap.pePercentile5y = stats.pe_5y_percentile !== null ? Number(stats.pe_5y_percentile.toFixed(1)) : null;
    snap.pbPercentile5y = stats.pb_5y_percentile !== null ? Number(stats.pb_5y_percentile.toFixed(1)) : null;
    snap.pePercentileAll = stats.pe_all_percentile !== null ? Number(stats.pe_all_percentile.toFixed(1)) : null;
    snap.pbPercentileAll = stats.pb_all_percentile !== null ? Number(stats.pb_all_percentile.toFixed(1)) : null;
    snap.ma20 = stats.ma_20;
    snap.ma60 = stats.ma_60;
    snap.ma120 = stats.ma_120;
    snap.ma250 = stats.ma_250;
    snap.priceBands = {
      p30: stats.price_30p_band,
      p50: stats.price_50p_band,
      p70: stats.price_70p_band,
      p90: stats.price_90p_band,
    };
  }

  // 3. 若无预计算，则在运行时计算简单百分位（基于已有的 PE/PB 历史）
  if (!stats && meta.has_valuation && (snap.pe !== null || snap.pb !== null)) {
    const history = getKlinesWithValuation(meta.code, 'day');
    const peSeries = history.map(k => k.pe).filter(v => v !== null && v !== undefined && !isNaN(v));
    const pbSeries = history.map(k => k.pb).filter(v => v !== null && v !== undefined && !isNaN(v));
    snap.pePercentileAll = _percentileRank(peSeries, snap.pe);
    snap.pbPercentileAll = _percentileRank(pbSeries, snap.pb);
  }

  // 4. 信号
  if (meta.has_valuation && snap.pePercentileAll !== null) {
    snap.signal = computeSignal(snap.pePercentile5y ?? snap.pePercentileAll, snap.pbPercentile5y ?? snap.pbPercentileAll);
    snap.signalLabel = signalToLabel(snap.signal);
    snap.signalEmoji = signalToEmoji(snap.signal);
  } else if (!meta.has_valuation) {
    snap.signal = 'NO_DATA';
    snap.signalLabel = '无估值';
    snap.signalEmoji = '⚪';
  }

  return snap;
}

function _percentileRank(series, value) {
  if (!Array.isArray(series) || series.length === 0 || value === null) return null;
  const below = series.filter(v => v <= value).length;
  return Number(((below / series.length) * 100).toFixed(1));
}

/**
 * 获取所有指数的估值总览（支持按 category 筛选、排序）
 */
function getOverview(options = {}) {
  const { category, sortBy, order } = options;
  const metas = listAllIndexMeta(category);
  const result = [];
  for (const meta of metas) {
    try {
      result.push(buildValuationSnapshot(meta));
    } catch (e) {
      log.error('getOverview: 处理', meta.code, '失败:', e.message);
    }
  }

  // 排序
  if (sortBy) {
    result.sort((a, b) => {
      const va = a[sortBy];
      const vb = b[sortBy];
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      return order === 'desc' ? (vb - va) : (va - vb);
    });
  }

  return result;
}

/**
 * 获取单个指数的完整详情（供详情页使用）
 * 含：K线（含估值）、元数据、统计指标
 */
function getDetail(code, period = 'day') {
  const meta = listAllIndexMeta().find(m => m.code === code);
  if (!meta) {
    return null;
  }
  const klines = getKlinesWithValuation(code, period);
  const stats = getIndexStats(code);
  return {
    meta,
    klines: klines || [],
    stats: stats || null,
    totalCount: klines.length,
    range: klines.length > 0 ? { first: klines[0].date, last: klines[klines.length - 1].date } : null,
  };
}

/**
 * 智能推荐对比指数
 * 逻辑：
 *   - 若标的分类匹配到某个"推荐基准"指数，则返回它
 *   - 否则默认返回沪深300
 */
function recommendBenchmark(category, subCategory) {
  const metas = listAllIndexMeta();
  const benchmarks = metas.filter(m => m.recommended_benchmark === 1);
  if (benchmarks.length === 0) {
    // 回退：沪深300
    return metas.find(m => m.code === '1.000300') || null;
  }

  // 尝试匹配分类
  if (category) {
    const match = benchmarks.find(m =>
      m.category === category || (subCategory && m.sub_category === subCategory)
    );
    if (match) return match;
  }

  // 默认: 宽基大盘（如果存在）
  const broad = benchmarks.find(m => m.category === '宽基' && m.sub_category === '大盘');
  return broad || benchmarks[0];
}

module.exports = {
  getOverview,
  getDetail,
  recommendBenchmark,
  buildValuationSnapshot,
};
