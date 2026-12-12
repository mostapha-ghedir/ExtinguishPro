import requests, json, sys
sys.stdout.reconfigure(encoding='utf-8')
r = requests.get('http://127.0.0.1:8000/products')
for p in r.json()[:10]:
    print(p['id'], p['name'], p['category'], p['price'])
