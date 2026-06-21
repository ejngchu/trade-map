import sqlite3
conn = sqlite3.connect('trade-map.db')
rows = conn.execute('SELECT s.code, s.name, s.count, s.earliest_date, s.latest_date FROM symbols s ORDER BY s.name').fetchall()
print("数据库中已有的指数：")
for r in rows:
    print(f'  {r[1]:<12} ({r[0]})  {r[2]:>5} 条  {r[3] or "-"} ~ {r[4] or "-"}')
conn.close()
