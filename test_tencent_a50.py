"""尝试腾讯财经搜中证A50"""
import requests
import pandas as pd

headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
    'Referer': 'https://stock.qq.com/',
}

codes = ['sh930050', 'sz930050', 'sh000905', 'sh000903', 'sh000510']
for code in codes:
    try:
        url = f"https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={code},day,2024-01-01,2026-12-31,640,qfq"
        r = requests.get(url, timeout=15, headers=headers)
        data = r.json()
        if data.get('data') and data['data'].get(code):
            kl = data['data'][code].get('day', [])
            if kl:
                print(f"{code}: {len(kl)} 条")
                print(f"  最后: {kl[-1]}")
                print(f"  第一: {kl[0]}")
            else:
                print(f"{code}: 有 data 但 day 为空")
        else:
            print(f"{code}: 无 data")
    except Exception as e:
        print(f"{code}: {e}")

# 再试一下 akshare 的东财接口（需要搜代码）
print("\n=== 尝试搜索中证A50 ===")
try:
    # 东财: 用 search_stock_by_name_em
    df = ak.stock_zh_index_daily_em(symbol="sh930050")
    print(f"拿到 {len(df)} 条")
    print(df.tail(3))
except Exception as e:
    print(f"失败: {e}")
