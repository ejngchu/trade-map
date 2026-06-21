import urllib.request, json
d = json.loads(urllib.request.urlopen('http://localhost:3080/api/summary').read())
print(f'可用分类: {d["categories"][:5]}')

# 用第一个分类
cat = d["categories"][0]
url = f'http://localhost:3080/api/category/{urllib.parse.quote(cat)}?index=1.000300&period=day'
d2 = json.loads(urllib.request.urlopen(url).read())
print(f'\n{cat}: {d2["category"]}, 指数: {d2["indexName"]}')
print(f'交易数: {len(d2["trades"])}, 指数K线: {d2["indexData"]["count"]} 条')
print(f'第一个交易: {d2["trades"][0]}')
