"""试试多种数据源拉取中证A50"""
import sys
try:
    import yfinance as yf
    print("=== yfinance 试试 ===")
    # 中证A50 的可能代码
    tickers = ['930050.SS', 'A50.SW', '000905.SS', '000300.SS']
    for t in tickers:
        try:
            data = yf.download(t, start='2024-01-01', progress=False)
            if len(data) > 0:
                print(f"{t}: {len(data)} 条, 最后: {data.index[-1].strftime('%Y-%m-%d')}={data.iloc[-1].get('Close', data.iloc[-1].get('close', 'N/A'))}")
            else:
                print(f"{t}: 无数据")
        except Exception as e:
            print(f"{t}: {e}")
except ImportError:
    print("yfinance 未安装，跳过")

print("\n=== akshare 的最新接口尝试 ===")
try:
    import akshare as ak
    # 试试指数列表接口
    df = ak.stock_zh_index_spot_em()
    print(f"拿到 {len(df)} 个指数")
    # 搜索"中证A50"
    if '名称' in df.columns:
        result = df[df['名称'].str.contains('A50', na=False)]
        print(f"\n包含 A50 的指数:")
        print(result)
    elif 'name' in df.columns:
        result = df[df['name'].str.contains('A50', na=False)]
        print(result)
except Exception as e:
    print(f"失败: {e}")
    import traceback
    traceback.print_exc()
