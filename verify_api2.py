import urllib.request, json
d = json.loads(urllib.request.urlopen('http://localhost:3080/api/summary').read())
print(f'总交易: {d["totalTrades"]}, 分类: {d["totalCategories"]}')
print(f'买入: ¥{sum(c["totalBuy"] for c in d["categoryStats"]):,.0f}')
for c in d["categoryStats"][:5]:
    print(f'  {c["name"]}: {c["tradeCount"]} 笔')
