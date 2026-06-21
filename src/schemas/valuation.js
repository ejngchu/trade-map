/**
 * 估值数据结构约定
 * - ValuationSnapshot: 估值总览页的单行数据
 * - IndexMeta: 指数元数据（分类/发布机构等）
 * - IndexStats: 预计算统计（百分位/均线/回撤/收益/估值带）
 */

const PERCENTILE_LOW = 30;
const PERCENTILE_HIGH = 70;

function computeSignal(pePercentile, pbPercentile) {
  // 低估值 < 30%, 正常 30-70%, 高估 > 70%
  const pe = pePercentile ?? null;
  const pb = pbPercentile ?? null;
  if (pe === null && pb === null) return 'UNKNOWN';

  if (pe !== null && pb !== null) {
    if (pe < PERCENTILE_LOW && pb < PERCENTILE_LOW) return 'GREEN';
    if (pe > PERCENTILE_HIGH || pb > PERCENTILE_HIGH) return 'RED';
    return 'YELLOW';
  }
  const single = pe !== null ? pe : pb;
  if (single < PERCENTILE_LOW) return 'GREEN';
  if (single > PERCENTILE_HIGH) return 'RED';
  return 'YELLOW';
}

function signalToLabel(signal) {
  switch (signal) {
    case 'GREEN': return '低估';
    case 'YELLOW': return '正常';
    case 'RED': return '高估';
    default: return '-';
  }
}

function signalToEmoji(signal) {
  switch (signal) {
    case 'GREEN': return '🟢';
    case 'YELLOW': return '🟡';
    case 'RED': return '🔴';
    default: return '⚪';
  }
}

module.exports = {
  PERCENTILE_LOW,
  PERCENTILE_HIGH,
  computeSignal,
  signalToLabel,
  signalToEmoji,
};
