"""
增量更新: 从上次的最新日期起, 更新所有指数的数据
"""
import akshare as ak
import requests
import sqlite3
import os
import time
import pandas as pd
from datetime import datetime

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'trade-map.db')

INDICES = [
    {"code": "1.000300", "name": "沪深300",    "sina": "sh000300"},
    {"code": "1.000905", "name": "中证500",    "sina": "sh000905"},
    {"code": "1.000852", "name": "中证1000",   "sina": "sh000852"},
    {"code": "0.399006", "name": "创业板指",    "sina": "sz399006"},
    {"code": "1.000688", "name": "科创50",     "sina": "sh000688"},
    {"code": "1.000922", "name": "中证红利",    "sina": "sh000922"},
    {"code": "1.000903", "name": "中证100",    "sina": "sh000903"},
    {"code": "1.000904", "name": "中证200",    "sina": "sh000904"},
    {"code": "11.000698", "name": "科创100",   "sina": "sh000698"},
    {"code": "1.000510", "name": "中证A500",   "sina": "sh000510"},
    {"code": "0.399411", "name": "红利低波100", "sina": "sz399411"},
    {"code": "0.399550", "name": "央视50",     "sina": "sz399550"},
    {"code": "9.930050", "name": "中证A50",   "csi": "930050"},
]


def get_existing_latest(conn, code):
    c = conn.cursor()
    row = c.execute("SELECT MAX(date) FROM klines WHERE code = ?", (code,)).fetchone()
    return row[0] if row and row[0] else None


def fetch_from_sina(code):
    """从新浪财经直接获取 (绕过 akshare day vs date bug)"""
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
        return df.sort_values('date').drop_duplicates('date')
    except Exception:
        return None


def fetch_from_csindex(code):
    """从中证指数 CSI 接口获取"""
    try:
        df = ak.stock_zh_index_hist_csindex(symbol=code)
        if df is None or len(df) == 0:
            return None
        df = df.rename(columns={
            '日期': 'date', '开盘': 'open', '最高': 'high',
            '最低': 'low', '收盘': 'close', '成交量': 'volume'
        })
        if 'date' in df.columns:
            df['date'] = pd.to_datetime(df['date'], errors='coerce').dt.strftime('%Y-%m-%d')
        return df.sort_values('date').drop_duplicates('date')
    except Exception:
        return None


def main():
    conn = sqlite3.connect(DB_PATH)
    c = conn.cursor()
    results = []

    for idx in INDICES:
        code = idx['code']
        name = idx['name']
        existing_latest = get_existing_latest(conn, code)

        df = None
        source = ''

        if 'sina' in idx:
            df = fetch_from_sina(idx['sina'])
            source = 'sina'

        if (df is None or len(df) == 0) and 'csi' in idx:
            df = fetch_from_csindex(idx['csi'])
            source = 'csi'

        if df is None or len(df) == 0:
            print(f"  [{name}] 无可用数据")
            results.append((name, 0, 'FAILED', ''))
            continue

        # 只保留晚于现有最新日期的数据
        if existing_latest:
            df = df[df['date'] > existing_latest]

        if len(df) == 0:
            print(f"  [{name}] 已是最新 (最新: {existing_latest})")
            results.append((name, 0, 'ALREADY_LATEST', source))
        else:
            rows = []
            for _, row in df.iterrows():
                rows.append((
                    code, row['date'],
                    float(row['open']), float(row['high']),
                    float(row['low']), float(row['close']),
                    float(row.get('volume', 0) or 0),
                ))
            c.executemany(
                "INSERT OR REPLACE INTO klines (code, date, open, high, low, close, volume) VALUES (?, ?, ?, ?, ?, ?, ?)",
                rows
            )
            stats = c.execute("SELECT COUNT(*), MIN(date), MAX(date) FROM klines WHERE code = ?", (code,)).fetchone()
            c.execute("""INSERT OR REPLACE INTO symbols (code, name, type, index_code, last_update, count, earliest_date, latest_date, source)
                VALUES (?, ?, 'index', NULL, ?, ?, ?, ?, ?)""",
                (code, name, datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
                 stats[0] or 0, stats[1], stats[2], source))
            conn.commit()
            print(f"  [{name}] 更新 {len(rows)} 条 ({df.iloc[0]['date']} ~ {df.iloc[-1]['date']}) [{source}]")
            results.append((name, len(rows), 'OK', source))

        time.sleep(1)

    conn.close()
    total = sum(r[1] for r in results)
    ok = sum(1 for r in results if r[2] == 'OK')
    latest = sum(1 for r in results if r[2] == 'ALREADY_LATEST')
    print(f"\n  增量更新完成: {ok} 新增 / {latest} 已最新 / 共 {total} 条")


if __name__ == '__main__':
    main()
