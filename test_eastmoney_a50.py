"""东方财富 API 抓取中证A50"""
import requests
import pandas as pd
from datetime import datetime

secids = [
    "1.930050",
    "11.930050",
    "0.930050",
    "1.000905",  # 中证500 验证
]

for secid in secids:
    try:
        url = f"https://push2his.eastmoney.com/api/qt/stock/kline/get?secid={secid}&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61&klt=101&fqt=0&beg=0&end=20500000"
        r = requests.get(url, timeout=20, headers={
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
            'Referer': 'https://quote.eastmoney.com/',
        })
        data = r.json()
        if not data.get('data') or not data['data'].get('klines'):
            print(f"{secid}: 无数据 (data={data.get('data')})")
            continue
        klines = data['data']['klines']
        print(f"{secid}: {len(klines)} 条  name={data['data'].get('name','')}")
        print(f"  第一条: {klines[0]}")
        print(f"  最后一条: {klines[-1]}")
    except Exception as e:
        print(f"{secid}: 失败 {e}")
