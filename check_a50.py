"""查看中证A50 的原始数据情况"""
import sqlite3

DB_PATH = r'E:\ejngchu\trade-map\trade-map.db'
conn = sqlite3.connect(DB_PATH)
c = conn.cursor()

print('=== symbols 表中的中证A50 ===')
rows = c.execute("SELECT * FROM symbols WHERE name LIKE '%A50%' OR code LIKE '%.930050'").fetchall()
for r in rows:
    print(r)

print('\n=== klines 中最新几条数据 ===')
rows = c.execute("SELECT date, open, high, low, close FROM klines WHERE code='9.930050' ORDER BY date DESC LIMIT 20").fetchall()
print(f"{'date':<12} {'open':>8} {'high':>8} {'low':>8} {'close':>8}")
for r in rows:
    print(f"{r[0]:<12} {r[1]:>8.2f} {r[2]:>8.2f} {r[3]:>8.2f} {r[4]:>8.2f}")

print('\n=== klines 中最早几条数据 ===')
rows = c.execute("SELECT date, open, high, low, close FROM klines WHERE code='9.930050' ORDER BY date ASC LIMIT 20").fetchall()
print(f"{'date':<12} {'open':>8} {'high':>8} {'low':>8} {'close':>8}")
for r in rows:
    print(f"{r[0]:<12} {r[1]:>8.2f} {r[2]:>8.2f} {r[3]:>8.2f} {r[4]:>8.2f}")

print('\n=== 中证A50 总数 ===')
count = c.execute("SELECT COUNT(*) FROM klines WHERE code='9.930050'").fetchone()
print(f"  {count[0]} 条")

conn.close()
