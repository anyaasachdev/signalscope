#!/usr/bin/env bash
# Run in the user's Terminal to verify the public feeds and the running preview.
set -euo pipefail
cd -- "$(dirname -- "$0")/.."
if [[ ! -x .venv/bin/python ]]; then
  python3 -m venv .venv
fi
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python collector/collect.py
.venv/bin/python - <<'PY'
import json
from pathlib import Path
from urllib.request import Request,urlopen
state=json.loads(Path('site/data/latest.json').read_text())
failed=[name for name,source in state['sources'].items() if source.get('status')!='ok']
for name,source in state['sources'].items():
    print(f"{name}: {source.get('status')} | observation {source.get('observed_at','unavailable')}")
if failed: raise SystemExit('LIVE CHECK FAILED: '+', '.join(failed)+'. Inspect the collector warnings above.')
pota=state['sources']['pota']
assert pota['received_count']==pota['accepted_count']+pota['rejected_count']+pota['duplicate_count']
assert state['spot_count']==len(state['spots'])==pota['accepted_count']
print(f"POTA response: {pota['received_count']} rows, {pota['accepted_count']} unique, {pota['rejected_count']} invalid, {pota['duplicate_count']} duplicates.")
for asset in ['','style.css','app.js','core.js','assets/logo.svg','assets/park-landscape.png','data/latest.json','data/history.json','data/model.json']:
    request=Request('http://127.0.0.1:8000/'+asset,headers={'Cache-Control':'no-cache'})
    with urlopen(request,timeout=20) as response:
        body=response.read();assert response.status==200,(asset,response.status)
        if asset=='data/latest.json': assert json.loads(body)['collected_at']==state['collected_at'],'Preview is serving a different dataset.'
    print('Preview asset OK:',asset or '/')
print('LIVE FEED AND PREVIEW ASSET CHECKS PASSED')
PY
.venv/bin/python model/train.py
.venv/bin/python -m unittest discover -s tests -v
node --test tests/*.test.mjs
node --check site/app.js
