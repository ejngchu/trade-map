"""直接用 requests 访问东财历史数据"""
import requests
import pandas as pd
import time

# 尝试用东方财富的历史数据接口
# 东财上: 中证A50 代码应该是 930050

# 方法1: 用东财行情页面接口
headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'application/json, text/plain, */*',
    'Referer': 'https://quote.eastmoney.com/',
}

# 东财通用 kline 接口，secid 格式需要尝试
test_codes = [
    ('1.930050', '沪市A50'),
    ('11.930050', '北交所A50'),
    ('0.930050', '深市A50'),
    ('1.000905', '中证500(验证)'),
    ('11.000698', '科创100(验证)'),
]

for secid, desc in test_codes:
    try:
        url = f"https://push2his.eastmoney.com/api/qt/stock/kline/get?secid={secid}&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61&klt=101&fqt=0&beg=0&end=20500000&lmt=5"
        r = requests.get(url, timeout=15, headers=headers)
        data = r.json()
        if data.get('data') and data['data'].get('klines'):
            print(f"\n{secid} [{desc}]: {len(data['data']['klines'])} 条")
            print(f"  name: {data['data'].get('name', '')}")
            print(f"  最新: {data['data']['klines'][-1]}")
        else:
            print(f"\n{secid} [{desc}]: 空 data={data.get('data')}")
    except Exception as e:
        print(f"\n{secid} [{desc}]: 失败 {e}")
    time.sleep(0.3)
