"""用 akshare 中证指数接口拉取中证A50 历史数据"""
import akshare as ak
import pandas as pd
import sqlite3
import sys
from datetime import datetime
import os

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'trade-map.db')

print("=== 拉取中证A50 (930050) 历史数据 ===")
try:
    df = ak.stock_zh_index_hist_csindex(symbol="930050")
    print(f"拿到 {len(df)} 条数据")
    if df is not None and len(df) > 0:
        print(f"列名: {df.columns.tolist()}")
        print(f"前3条:\n{df.head(3)}")
        print(f"后3条:\n{df.tail(3)}")
        
        # 整理数据
        # CSI 接口返回的列通常是：日期, 开盘, 最高, 最低, 收盘, 成交量, ...
        # 需要统一成标准列名
        if '日期' in df.columns:
            df = df.rename(columns={
                '日期': 'date',
                '开盘': 'open',
                '最高': 'high',
                '最低': 'low',
                '收盘': 'close',
                '成交量': 'volume',
            })
        df['date'] = pd.to_datetime(df['date'], errors='coerce').dt.strftime('%Y-%m-%d')
        df = df.sort_values('date').drop_duplicates('date').reset_index(drop=True)
        
        for col in ['open', 'high', 'low', 'close']:
            if col in df.columns:
                df[col] = pd.to_numeric(df[col], errors='coerce')
        if 'volume' not in df.columns:
            df['volume'] = 0
        else:
            df['volume'] = pd.to_numeric(df['volume'], errors='coerce').fillna(0)
        
        # 写入数据库
        code = '9.930050'
        name = '中证A50'
        conn = sqlite3.connect(DB_PATH)
        c = conn.cursor()
        
        c.execute(f"DELETE FROM klines WHERE code='{code}'")
        print(f"清空旧数据")
        
        rows = []
        for _, row in df.iterrows():
            rows.append((
                code,
                row['date'],
                float(row['open']),
                float(row['high']),
                float(row['low']),
                float(row['close']),
                float(row['volume']),
            ))
        c.executemany(
            "INSERT OR REPLACE INTO klines (code, date, open, high, low, close, volume) VALUES (?, ?, ?, ?, ?, ?, ?)",
            rows
        )
        print(f"写入 {len(rows)} 条 K线")
        
        c.execute("""INSERT OR REPLACE INTO symbols (code, name, type, index_code, last_update, count, earliest_date, latest_date, source)
            VALUES (?, ?, 'index', NULL, ?, ?, ?, ?, 'CSI(akshare)')""",
            (code, name, datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
             len(df), df.iloc[0]['date'], df.iloc[-1]['date']))
        conn.commit()
        conn.close()
        
        print(f"范围: {df.iloc[0]['date']} ~ {df.iloc[-1]['date']}")
        print(f"最近 close: {df.iloc[-1]['close']}")
        print("成功！")
except Exception as e:
    print(f"失败: {e}")
    import traceback
    traceback.print_exc()
