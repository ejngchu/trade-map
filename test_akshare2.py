"""测试 akshare 其他接口拉取中证A50"""
import akshare as ak
import pandas as pd

# 方法1: akshare 的新浪接口
print("=== 测试 ak.stock_zh_index_daily(symbol='sh930050') ===")
try:
    df = ak.stock_zh_index_daily(symbol="sh930050")
    print(f"拿到 {len(df)} 条")
    print(df.tail(5))
except Exception as e:
    print(f"失败: {e}")

print("\n=== 测试 ak.stock_zh_index_daily_em(symbol='sh930050') ===")
try:
    df = ak.stock_zh_index_daily_em(symbol="sh930050")
    print(f"拿到 {len(df)} 条")
    print(df.tail(5))
except Exception as e:
    print(f"失败: {e}")

print("\n=== 测试新浪直接接口 ===")
import requests
url = "https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol=sh000905&scale=240&ma=no&datalen=5"
try:
    r = requests.get(url, timeout=15)
    data = r.json()
    print(f"sh000905: {data[-1] if data else '空'}")
except Exception as e:
    print(f"失败: {e}")

# 让我也测试一下 000905 指数在新浪是否能拿到最新数据
print("\n=== 检查更多代码 ===")
for code in ['sh000905', 'sz399006', 'sh000300', 'sh000016', 'sh000001', 'sz399001']:
    try:
        url = f"https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol={code}&scale=240&ma=no&datalen=3"
        r = requests.get(url, timeout=10)
        d = r.json()
        if d:
            print(f"{code}: {d[-1].get('close', d[-1]) if isinstance(d[-1], dict) else d[-1]}")
        else:
            print(f"{code}: 空")
    except Exception as e:
        print(f"{code}: {e}")
