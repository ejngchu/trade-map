const https = require('https');

const tests = [
  { code: '1.000688', name: '科创50' },
  { code: '1.000016', name: '上证50' },
  { code: '1.000300', name: '沪深300' },
  { code: '1.000905', name: '中证500' },
  { code: '1.000852', name: '中证1000' },
  { code: '1.000001', name: '上证指数' },
  { code: '0.399006', name: '创业板指' },
  { code: '0.399001', name: '深证成指' },
  // 中证A50
  { code: '1.931350', name: '中证A50(试1)' },
  { code: '0.931350', name: '中证A50(试2)' },
  { code: '1.931580', name: '中证A50(试3)' },
  { code: '0.931580', name: '中证A50(试4)' },
  // 科创100
  { code: '1.000698', name: '科创100(试1)' },
  { code: '0.399698', name: '科创100(试2)' },
  { code: '0.000698', name: '科创100(试3)' },
  { code: '8.000698', name: '科创100(试4)' },
  // 中证2000
  { code: '1.000932', name: '中证2000(试1)' },
  { code: '0.399932', name: '中证2000(试2)' },
  // 国证2000
  { code: '0.399303', name: '国证2000(试1)' },
  // 中证100
  { code: '0.000903', name: '中证100(试1)' },
  { code: '1.000903', name: '中证100(试2)' },
  // 其他
  { code: '1.000006', name: '深证B指(试)' },
  { code: '0.399106', name: '深证综指(试)' },
  { code: '0.399100', name: '新指数(试)' },
  // 恒生系列
  { code: '100.HSI', name: '恒生指数(试)' },
  { code: '100.HSCEI', name: '恒生科技(试)' },
  // 纳斯达克
  { code: '100.NDX', name: '纳斯达克100(试)' },
];

function testIndex(t, attempt = 0) {
  return new Promise((resolve) => {
    const path = `/api/qt/stock/kline/get?secid=${t.code}&ut=bd1d9ddb0408970cfbf256bfe827870&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61&klt=101&fqt=0&beg=20260101&end=20260617&lmt=100000`;
    const options = {
      hostname: 'push2his.eastmoney.com',
      path,
      headers: {
        'Referer': 'https://quote.eastmoney.com/',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'application/json, text/plain, */*',
      },
      timeout: 15000,
    };
    const start = Date.now();
    const req = https.get(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (json.data && json.data.klines && json.data.klines.length > 0) {
            const last = json.data.klines[json.data.klines.length - 1].split(',');
            resolve({ code: t.code, name: json.data.name, count: json.data.klines.length, lastClose: last[2], ok: true });
          } else {
            if (attempt < 2) {
              setTimeout(() => resolve(testIndex(t, attempt + 1)), 500);
            } else {
              resolve({ code: t.code, name: '无数据', count: 0, ok: false });
            }
          }
        } catch(e) {
          if (attempt < 2) {
            setTimeout(() => resolve(testIndex(t, attempt + 1)), 500);
          } else {
            resolve({ code: t.code, error: e.message, ok: false });
          }
        }
      });
    });
    req.on('timeout', () => {
      if (attempt < 2) {
        req.destroy();
        setTimeout(() => resolve(testIndex(t, attempt + 1)), 1000);
      } else {
        req.destroy(new Error('timeout'));
        resolve({ code: t.code, error: 'timeout', ok: false });
      }
    });
    req.on('error', (e) => {
      if (attempt < 2) {
        setTimeout(() => resolve(testIndex(t, attempt + 1)), 1000);
      } else {
        resolve({ code: t.code, error: e.message, ok: false });
      }
    });
  });
}

(async () => {
  console.log('测试 ' + tests.length + ' 个指数代码...\n');
  console.log('结果:');
  for (const t of tests) {
    const r = await testIndex(t);
    if (r.ok) {
      console.log('  ✓ ' + t.name.padEnd(20) + ' | code: ' + t.code.padEnd(15) + ' | 返回: ' + r.name.padEnd(12) + ' | 点数: ' + r.count + ' | 最新: ' + r.lastClose);
    } else {
      console.log('  ✗ ' + t.name.padEnd(20) + ' | code: ' + t.code.padEnd(15) + ' | ' + (r.error || r.name));
    }
    await new Promise(res => setTimeout(res, 300));
  }
  console.log('\n完成');
})();
