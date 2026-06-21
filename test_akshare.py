import requests
import json
import time

print("=== 测试腾讯接口带日期范围 (模拟 Node.js fetcher) ===\n")

def try_tencent_range(code, start, end, count=2000):
    url = f"https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={code},day,{start},{end},{count},qfq"
    try:
        r = requests.get(url, timeout=20,
                        headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
                                'Referer': 'https://stock.qq.com/'})
        data = r.json()
        if data.get('data') and data['data'].get(code) and data['data'][code].get('day'):
            kl = data['data'][code]['day']
            first = kl[0] if kl else None
            last = kl[-1] if kl else None
            return f"OK {len(kl)} 条, first={first[0] if first else '?'}:{first[2] if first else '?'}, last={last[0] if last else '?'}:{last[2] if last else '?'}"
        return f"空数据, code={data.get('code')}, msg={data.get('msg')}, data_keys={list(data.get('data', {}).keys())}"
    except Exception as e:
        return f"ERR: {str(e)[:80]}"

codes = [
    ('沪深300', 'sh000300'),
    ('科创100', 'sh000874'),
    ('中证A50', 'sh932275'),
    ('中证A500', 'sh932278'),
    ('中证红利', 'sh000922'),
    ('中证100', 'sh000903'),
    ('中证200', 'sh000904'),
    ('中证1000', 'sh000852'),
    ('科创50', 'sh000688'),
    ('创业板指', 'sz399006'),
]

# Test with two ranges to maximize data
for name, code in codes:
    r1 = try_tencent_range(code, '2014-01-01', '2018-03-19', 2000)
    r2 = try_tencent_range(code, '2018-03-20', '', 2000)
    print(f"  {name}({code}): {r1}")
    print(f"  {' '*(len(name))} {' '*(len(code))}:{r2}")
    time.sleep(0.5)

print("\n=== 测试新浪 API 直接访问 (检查代码变体) ===")
def try_sina(code):
    url = f"https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol={code}&scale=240&ma=no&datatype=json&datalen=10"
    try:
        r = requests.get(url, timeout=15,
                        headers={'User-Agent': 'Mozilla/5.0', 'Referer': 'https://finance.sina.com.cn'})
        data = r.json()
        if isinstance(data, list) and len(data) > 0:
            return f"OK {len(data)} 条, first={data[0].get('day')}, last={data[-1].get('day')}, close={data[-1].get('close')}"
        return f"空数据 type={type(data)}"
    except Exception as e:
        return f"ERR: {str(e)[:80]}"

for name, code in [('科创100 sh', 'sh000874'), ('科创100 sz', 'sz399874'),
                   ('中证A50 sh', 'sh932275'), ('中证A50 0', '932275'),
                   ('中证A500 sh', 'sh932278'), ('中证A50 sz', 'sz399375'),
                   ('中证A500 sz', 'sz399378'),
                   ('沪深300 sh', 'sh000300'), ('沪深300 6位', '000300')]:
    print(f"  {name}({code}): {try_sina(code)}")
    time.sleep(0.3)

print("\n=== 直接查询: 搜索 科创100 / 中证A50 / 中证A500 最近的数值 ===")
# 科创100 最新点数大约是... 这需要我们先查一个在线数据源
# 中证A50 大约是...
# 中证A500 大约是...

# 尝试从新浪财经的实时报价接口查询这些指数
def try_sina_quote(code):
    url = f"https://hq.sinajs.cn/list={code}"
    try:
        r = requests.get(url, timeout=10,
                        headers={'User-Agent': 'Mozilla/5.0', 'Referer': 'https://finance.sina.com.cn'})
        return r.text[:200]
    except Exception as e:
        return f"ERR: {str(e)[:80]}"

for code in ['sh000874', 'sh932275', 'sh932278', 'sh000300', 'sz399375', 'sz399378', 'sh000922']:
    result = try_sina_quote(code)
    print(f"  {code}: {result}")
    time.sleep(0.3)
