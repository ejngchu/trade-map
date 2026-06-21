"""
使用 akshare 抓取指数历史 K线数据，写入 SQLite 数据库
数据源优先级:
  1. 新浪财经 (直接 API, 绕过 akshare bug) - 历史最久, 可到 2002 年
  2. 腾讯财经 (web.ifzq.gtimg.cn) - 作为补充和数据校准
  3. CSI 中证指数 (akshare stock_zh_index_hist_csindex) - 补充某些指数
"""
import akshare as ak
import requests
import sqlite3
import os
import sys
import time
import pandas as pd
from datetime import datetime

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'trade-map.db')

INDICES = [
    # 主要宽基指数
    {"code": "1.000001", "name": "上证指数",     "sina": "sh000001"},
    {"code": "0.399001", "name": "深证成指",     "sina": "sz399001"},
    {"code": "1.000016", "name": "上证50",      "sina": "sh000016"},
    {"code": "1.000300", "name": "沪深300",     "sina": "sh000300"},
    {"code": "1.000905", "name": "中证500",     "sina": "sh000905"},
    {"code": "1.000852", "name": "中证1000",    "sina": "sh000852"},
    {"code": "0.399006", "name": "创业板指",     "sina": "sz399006"},
    {"code": "1.000688", "name": "科创50",      "sina": "sh000688"},
    # 风格 / 主题指数
    {"code": "1.000903", "name": "中证100",     "sina": "sh000903"},
    {"code": "1.000904", "name": "中证200",     "sina": "sh000904"},
    {"code": "1.000922", "name": "中证红利",     "sina": "sh000922"},
    {"code": "1.000510", "name": "中证A500",    "sina": "sh000510"},
    {"code": "11.000698", "name": "科创100",    "sina": "sh000698"},
    {"code": "0.399411", "name": "红利低波100",  "sina": "sz399411"},
    {"code": "0.399550", "name": "央视50",      "sina": "sz399550"},
    # 中证A50 (CSI独有代码)
    {"code": "9.930050", "name": "中证A50",     "csi": "930050"},
]


def init_db():
    """初始化数据库表结构, 动态兼容旧表"""
    conn = sqlite3.connect(DB_PATH)
    c = conn.cursor()
    c.execute("""CREATE TABLE IF NOT EXISTS klines (
        code TEXT NOT NULL, date TEXT NOT NULL,
        open REAL, high REAL, low REAL, close REAL, volume REAL,
        PRIMARY KEY (code, date))""")
    c.execute("""CREATE TABLE IF NOT EXISTS symbols (
        code TEXT PRIMARY KEY, name TEXT, type TEXT, index_code TEXT,
        last_update TEXT, count INTEGER DEFAULT 0,
        earliest_date TEXT, latest_date TEXT, source TEXT)""")
    # 兼容旧数据库: 检查并添加缺失的 source 列
    cols = [row[1] for row in c.execute("PRAGMA table_info(symbols)").fetchall()]
    if 'source' not in cols:
        c.execute("ALTER TABLE symbols ADD COLUMN source TEXT")
    c.execute("CREATE INDEX IF NOT EXISTS idx_klines_code ON klines(code)")
    c.execute("CREATE INDEX IF NOT EXISTS idx_klines_date ON klines(date)")
    conn.commit()
    return conn


def fetch_from_sina(code):
    """从新浪财经直接获取历史 K线 (绕过 akshare bug: day vs date)"""
    try:
        url = f"https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol={code}&scale=240&ma=no&datalen=3000"
        r = requests.get(url, timeout=20)
        data = r.json()
        if not data:
            return None
        df = pd.DataFrame(data)
        # 新浪返回的字段是 "day"，akshare 预期 "date"
        if 'day' in df.columns:
            df = df.rename(columns={'day': 'date'})
        df['date'] = pd.to_datetime(df['date'], errors='coerce').dt.strftime('%Y-%m-%d')
        df = df.sort_values('date').drop_duplicates('date')
        return df if len(df) > 0 else None
    except Exception as e:
        print(f"    [Sina 失败] {e}")
        return None


def fetch_from_csindex(code):
    """从中证指数 CSI 接口获取历史 K线 (akshare stock_zh_index_hist_csindex)"""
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
        df = df.sort_values('date').drop_duplicates('date')
        return df if len(df) > 0 else None
    except Exception as e:
        print(f"    [CSI 失败] {e}")
        return None


def fetch_from_tencent(code, start, end, count=2000):
    """从腾讯财经获取指定日期范围的 K线"""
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
    """合并新浪和腾讯的数据: 新浪优先 (历史长), 腾讯补充缺失的最近数据"""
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


def fetch_index(idx):
    """抓取单个指数的完整数据"""
    code = idx['code']
    name = idx['name']
    print(f"\n[{name} ({code})]")

    sina_df = None
    tencent_df = None
    csi_df = None

    # 1. 新浪财经
    if 'sina' in idx:
        print("  新浪财经...", end=" ")
        sys.stdout.flush()
        sina_df = fetch_from_sina(idx['sina'])
        if sina_df is not None:
            print(f"获取 {len(sina_df)} 条 ({sina_df.iloc[0]['date']} ~ {sina_df.iloc[-1]['date']})")
        else:
            print("无数据")

    # 2. 腾讯财经补充 (仅用于有 sina 数据的指数)
    if 'sina' in idx and sina_df is not None:
        print("  腾讯财经(补充)...", end=" ")
        sys.stdout.flush()
        try:
            part1 = fetch_from_tencent(idx['sina'], '2014-01-01', '2018-03-19', 2000)
            time.sleep(0.5)
            part2 = fetch_from_tencent(idx['sina'], '2018-03-20', '', 2000)
            if part1 is not None and part2 is not None:
                tencent_df = pd.concat([part1, part2], ignore_index=True)
            elif part1 is not None:
                tencent_df = part1
            elif part2 is not None:
                tencent_df = part2
            if tencent_df is not None:
                tencent_df = tencent_df.sort_values('date').drop_duplicates('date')
                print(f"获取 {len(tencent_df)} 条 ({tencent_df.iloc[0]['date']} ~ {tencent_df.iloc[-1]['date']})")
            else:
                print("无数据")
        except Exception as e:
            print(f"失败: {e}")

    # 3. CSI 中证指数 (用于 sina 无数据的指数)
    if 'csi' in idx:
        print("  CSI中证指数...", end=" ")
        sys.stdout.flush()
        csi_df = fetch_from_csindex(idx['csi'])
        if csi_df is not None:
            print(f"获取 {len(csi_df)} 条 ({csi_df.iloc[0]['date']} ~ {csi_df.iloc[-1]['date']})")
        else:
            print("无数据")

    # 4. 合并
    final_df = merge_sources(sina_df, tencent_df)
    if final_df is None or len(final_df) == 0:
        final_df = csi_df

    if final_df is None or len(final_df) == 0:
        print(f"  跳过 {name}: 所有数据源均无可用数据")
        return {'success': False, 'count': 0, 'reason': 'all sources failed'}

    final_df = final_df.sort_values('date').drop_duplicates('date').reset_index(drop=True)
    print(f"  合并后: {len(final_df)} 条 ({final_df.iloc[0]['date']} ~ {final_df.iloc[-1]['date']})")

    return {
        'success': True,
        'count': len(final_df),
        'earliest': final_df.iloc[0]['date'],
        'latest': final_df.iloc[-1]['date'],
        'data': final_df,
    }


def write_to_db(conn, idx, result):
    """将抓取结果写入数据库"""
    code = idx['code']
    name = idx['name']
    c = conn.cursor()

    # 先清空该指数的旧数据
    c.execute("DELETE FROM klines WHERE code = ?", (code,))
    print(f"  数据库: 清空旧数据")

    # 批量插入
    rows = []
    for _, row in result['data'].iterrows():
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
    print(f"  数据库: 写入 {len(rows)} 条 K线")

    # 更新元数据
    c.execute("""INSERT OR REPLACE INTO symbols (code, name, type, index_code, last_update, count, earliest_date, latest_date, source)
        VALUES (?, ?, 'index', NULL, ?, ?, ?, ?, 'akshare(sina+tencent)')""",
        (code, name, datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
         result['count'], result['earliest'], result['latest']))

    conn.commit()


def main():
    print("=" * 60)
    print(f"  akshare 指数数据抓取 - 数据库: {DB_PATH}")
    print("=" * 60)

    conn = init_db()

    results = []
    for idx in INDICES:
        result = fetch_index(idx)
        if result['success']:
            write_to_db(conn, idx, result)
            results.append({'code': idx['code'], 'name': idx['name'],
                           'count': result['count'], 'earliest': result['earliest'],
                           'latest': result['latest'], 'status': 'OK'})
        else:
            results.append({'code': idx['code'], 'name': idx['name'],
                           'count': 0, 'earliest': '-', 'latest': '-', 'status': 'SKIP'})
        time.sleep(1)  # 避免请求过快被封禁

    conn.close()

    print("\n" + "=" * 60)
    print("  抓取汇总")
    print("=" * 60)
    for r in results:
        print(f"  {r['name']:<10} ({r['code']}): {r['status']}  {r['count']:>5} 条  {r['earliest']} ~ {r['latest']}")
    total = sum(r['count'] for r in results)
    ok = sum(1 for r in results if r['status'] == 'OK')
    print(f"\n  总计: {ok}/{len(results)} 指数成功, {total} 条 K线数据")
    print(f"  数据库: {DB_PATH}")


if __name__ == '__main__':
    main()
