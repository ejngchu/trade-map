import requests, time
for c in ['sh930050', 'sh000905', 'sz399550', 'sh000016', 'sh000874', 'sh930050', 'sz930050', 'sh399550']:
    url = f'https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol={c}&scale=240&ma=no&datalen=10'
    try:
        r = requests.get(url, timeout=15)
        d = r.json()
        if d and len(d) > 0:
            last = d[-1]
            print(f'{c}: {len(d)}条, 最近 close={last.get("close", last.get("day"))}')
        else:
            print(f'{c}: 空 (返回:{d})')
    except Exception as e:
        print(f'{c}: {e}')
    time.sleep(0.3)
