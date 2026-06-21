import sys, json, urllib.request

indices = json.loads(urllib.request.urlopen('http://localhost:3080/api/index-list').read())
print(f'共 {len(indices)} 个指数')
for i in indices:
    print(f'  {i["name"]:12} ({i["code"]})')

print()
print('--- 测试分类数据 ---')
summary = json.loads(urllib.request.urlopen('http://localhost:3080/api/summary').read())
print(f'总交易: {summary["totalTrades"]}, 分类数: {summary["totalCategories"]}')
for c in summary["categoryStats"][:3]:
    print(f'  {c["name"]}: {c["tradeCount"]} 笔, 买入 ¥{c["totalBuy"]:,.0f}, 收益 ¥{c["totalProfit"]:,.0f}')
