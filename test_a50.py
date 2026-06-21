"""测试用多种方法抓取中证A50 重新抓取"""
import requests
import pandas as pd
import sqlite3
import sys
import time
from datetime import datetime
import os

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'trade-map.db')

def fetch_from_sina(code):
    try:
        url = f"https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol={code}&scale=240&ma=no&datalen=3000"
        r = requests.get(url, timeout=20)
        data = r.json()
        if not data:
            return None
        df = pd.DataFrame(data)
        if 'day' in df.columns:
            df = df.rename(columns={'day': 'date'})
        df['date'] = pd.to_datetime(df['date'], errors='coerce').dt.strftime('%Y-%m-%d')
        df = df.sort_values('date').drop_duplicates('date')
        return df if len(df) > 0 else None
    except Exception as e:
        print(f"    [Sina 失败] {e}")
        return None

def fetch_from_tencent(code, start, end, count=2000):
    url = f"https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={code},day,{start},{end},{count},qfq"
    try:
        r = requests.get(url, timeout=20,
                        headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
                                 'Referer': 'https://stock.qq.com/'})
        data = r.json()
        if not data.get('data') or not data['data'].get(code):
            return None
        kl = data['data'][code].get('day', [])
        if not kl:
            return None
        rows = []
        for item in kl:
            if len(item) >= 5:
                rows.append({
                    'date': item[0],
                    'open': float(item[1]),
                    'close': float(item[2]),
                    'high': float(item[3]),
                    'low': float(item[4]),
                    'volume': float(item[5]) if len(item) > 5 else 0,
                })
        if not rows:
            return None
        return pd.DataFrame(rows)
    except Exception as e:
        print(f"    [Tencent 失败] {e}")
        return None

print("=== 测试新浪财经 ===")
codes_to_try_sina = [
    ("sh930050", "新浪 sh930050"),
    ("sz399550", "新浪 sz399550"),
    ("sh000016", "新浪 sh000016 (上证50 验证)"),
]

for code, desc in codes_to_try_sina:
    print(f"\n{desc}: ", end="")
    df = fetch_from_sina(code)
    if df is not None:
        print(f"{len(df)} 条 ({df.iloc[0]['date']} ~ {df.iloc[-1]['date']})")
        print(f"  最新 close={df.iloc[-1]['close']}")
    else:
        print("无数据")
    time.sleep(0.5)

print("\n=== 测试腾讯财经 ===")
codes_to_try_tencent = [
    ("sh930050", "腾讯 sh930050"),
]
for code, desc in codes_to_try_tencent:
    print(f"\n{desc}: ", end="")
    part1 = fetch_from_tencent(code, '2018-01-01', '2022-01-01', 2000)
    time.sleep(0.3)
    part2 = fetch_from_tencent(code, '2022-01-02', '', 2000)
    all_parts = [p for p in [part1, part2] if p is not None]
    if all_parts:
        df = pd.concat(all_parts, ignore_index=True)
        df = df.sort_values('date').drop_duplicates('date')
        print(f"{len(df)} 条 ({df.iloc[0]['date']} ~ {df.iloc[-1]['date']})")
        print(f"  最新 close={df.iloc[-1]['close']}")
    else:
        print("无数据")
