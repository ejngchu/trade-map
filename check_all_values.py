import sqlite3
conn = sqlite3.connect(r'E:\ejngchu\trade-map\trade-map.db')
c = conn.cursor()

codes = [
    ('1.000905', '中证500'),
    ('0.399550', '央视50'),
    ('1.000016', '上证50'),
    ('9.930050', '中证A50'),
    ('1.000300', '沪深300'),
    ('0.399006', '创业板指'),
    ('1.000688', '科创50'),
    ('1.000510', '中证A500'),
    ('11.000698', '科创100'),
]

for code, name in codes:
    rows = c.execute(f"SELECT date, close FROM klines WHERE code='{code}' ORDER BY date DESC LIMIT 5").fetchall()
    first = c.execute(f"SELECT date, close FROM klines WHERE code='{code}' ORDER BY date ASC LIMIT 1").fetchone()
    count = c.execute(f"SELECT COUNT(*) FROM klines WHERE code='{code}'").fetchone()
    if rows:
        print(f"\n{name} ({code}) - 共{count[0]}条 - 起始: {first[0]}={first[1]:.2f}")
        print(f"  最近5条:")
        for r in rows:
            print(f"    {r[0]}: {r[1]:.2f}")
    else:
        print(f"\n{name} ({code}): 无数据")

conn.close()
