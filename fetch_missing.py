"""只拉取缺失的指数（上证50、深证成指）"""
import requests
import sqlite3
import pandas as pd
import sys
import time
from datetime import datetime
import os

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'trade-map.db')

INDICES = [
    {"code": "1.000016", "name": "上证50",      "sina": "sh000016"},
    {"code": "0.399001", "name": "深证成指",     "sina": "sz399001"},
]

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

def merge_sources(sina_df, tencent_df):
    if sina_df is not None and tencent_df is not None:
        sina_dates = set(sina_df['date'].values)
        tencent_only = tencent_df[~tencent_df['date'].isin(sina_dates)]
        if len(tencent_only) > 0:
            merged = pd.concat([sina_df, tencent_only], ignore_index=True)
        else:
            merged = sina_df.copy()
        merged = merged.sort_values('date').drop_duplicates('date')
        return merged
    elif sina_df is not None:
        return sina_df.copy()
    elif tencent_df is not None:
        return tencent_df.copy()
    return None

def main():
    conn = sqlite3.connect(DB_PATH)
    c = conn.cursor()

    for idx in INDICES:
        code = idx['code']
        name = idx['name']
        print(f"\n[{name} ({code})]")

        sina_df = None
        tencent_df = None

        print("  新浪财经...", end=" ")
        sys.stdout.flush()
        sina_df = fetch_from_sina(idx['sina'])
        if sina_df is not None:
            print(f"{len(sina_df)} 条 ({sina_df.iloc[0]['date']} ~ {sina_df.iloc[-1]['date']})")
        else:
            print("无数据")

        if sina_df is not None:
            print("  腾讯财经(补充)...", end=" ")
            sys.stdout.flush()
            part1 = fetch_from_tencent(idx['sina'], '2014-01-01', '2018-03-19', 2000)
            time.sleep(0.3)
            part2 = fetch_from_tencent(idx['sina'], '2018-03-20', '', 2000)
            if part1 is not None and part2 is not None:
                tencent_df = pd.concat([part1, part2], ignore_index=True)
            elif part1 is not None:
                tencent_df = part1
            elif part2 is not None:
                tencent_df = part2
            if tencent_df is not None:
                tencent_df = tencent_df.sort_values('date').drop_duplicates('date')
                print(f"{len(tencent_df)} 条")
            else:
                print("无数据")

        final_df = merge_sources(sina_df, tencent_df)
        if final_df is None or len(final_df) == 0:
            print(f"  跳过 {name}: 所有数据源均无可用数据")
            continue

        final_df = final_df.sort_values('date').drop_duplicates('date').reset_index(drop=True)
        print(f"  合并后: {len(final_df)} 条 ({final_df.iloc[0]['date']} ~ {final_df.iloc[-1]['date']})")

        # 写入数据库
        c.execute("DELETE FROM klines WHERE code = ?", (code,))
        rows = []
        for _, row in final_df.iterrows():
            rows.append((
                code,
                row['date'],
                float(row['open']),
                float(row['high']),
                float(row['low']),
                float(row['close']),
                float(row.get('volume', 0) or 0),
            ))
        c.executemany(
            "INSERT OR REPLACE INTO klines (code, date, open, high, low, close, volume) VALUES (?, ?, ?, ?, ?, ?, ?)",
            rows
        )
        print(f"  写入 {len(rows)} 条 K线")
        c.execute("""INSERT OR REPLACE INTO symbols (code, name, type, index_code, last_update, count, earliest_date, latest_date, source)
            VALUES (?, ?, 'index', NULL, ?, ?, ?, ?, 'akshare(sina+tencent)')""",
            (code, name, datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
             len(final_df), final_df.iloc[0]['date'], final_df.iloc[-1]['date']))
        conn.commit()
        time.sleep(1)

    conn.close()
    print("\n完成")

if __name__ == '__main__':
    main()
