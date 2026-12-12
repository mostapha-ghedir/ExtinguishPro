import requests

for id in [17, 19, 20]:
    try:
        r = requests.get(f'http://127.0.0.1:8000/operations/{id}')
        data = r.json()
        print(f'Op {id}: status={r.status_code}, customer={data.get("customer_name")}, items={len(data.get("items", []))}')
    except Exception as e:
        print(f'Op {id}: ERROR {e}')
