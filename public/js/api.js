const API = {
  getSummary: () => fetch('/api/summary').then(r => r.json()),
  getCategory: (name, index, period) =>
    fetch(`/api/category/${encodeURIComponent(name)}?index=${index}&period=${period || 'day'}`)
      .then(r => r.json()),
  getKline: (code, period) =>
    fetch(`/api/kline/${encodeURIComponent(code)}?period=${period || 'day'}`)
      .then(r => r.json()),
  getIndexList: () => fetch('/api/index-list').then(r => r.json()),
  refreshCache: () => fetch('/api/refresh').then(r => r.json()),
  deleteSymbol: (code) =>
    fetch(`/api/symbol/${encodeURIComponent(code)}`, { method: 'DELETE' }).then(r => r.json()),
  getHealth: () => fetch('/api/health').then(r => r.json()),
  getStats: () => fetch('/api/stats').then(r => r.json()),
  getLarkCheck: () => fetch('/api/lark/check').then(r => r.json()),
  refreshLark: () => fetch('/api/lark/refresh', { method: 'POST' }).then(r => r.json()),
};
