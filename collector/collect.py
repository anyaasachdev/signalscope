"""Fetch public observations; preserve source state and collection coverage."""
import csv
import hashlib
import json
import logging
import math
import os
from pathlib import Path
import re
import tempfile
import time
from datetime import datetime, timedelta, timezone
import requests

ROOT = Path(__file__).resolve().parents[1]
UTC = timezone.utc
STATION = {'name': 'Troy, New York', 'latitude': 42.7298, 'longitude': -73.6789}
BANDS = {'160m': (1800,2000), '80m': (3500,4000), '60m': (5330,5410), '40m': (7000,7300), '30m': (10100,10150), '20m': (14000,14350), '17m': (18068,18168), '15m': (21000,21450), '12m': (24890,24990), '10m': (28000,29700), '6m': (50000,54000), '2m': (144000,148000)}
URLS = {'pota': 'https://api.pota.app/spot/activator', 'solar_flux': 'https://services.swpc.noaa.gov/json/f107_cm_flux.json', 'kp': 'https://services.swpc.noaa.gov/json/planetary_k_index_1m.json'}
FIELDS = ['spotId','activator','reference','name','frequency','band','mode','latitude','longitude','spotTime','collected_at','snr_db','source','flux','kp','distance_km','distance_miles','bearing_deg','direction','distance_bucket','hour_utc']

def iso(dt): return dt.astimezone(UTC).isoformat().replace('+00:00','Z')
def date(value):
    dt = datetime.fromisoformat(str(value).replace('Z','+00:00'))
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)
def number(value):
    if isinstance(value,bool): return None
    try:
        n = float(value)
        return n if math.isfinite(n) else None
    except (ValueError, TypeError): return None

def band_for(value):
    n = number(value)
    return next((b for b,(lo,hi) in BANDS.items() if n is not None and lo <= n <= hi), 'Other')
def bucket(d):
    if d is None: return None
    return next((i for i,x in enumerate([500,1500,3000,6000]) if d < x),4)
def geography(lat,lon):
    p1,p2 = map(math.radians,[STATION['latitude'],lat]); dl = math.radians(lon-STATION['longitude']); dp=p2-p1
    a=math.sin(dp/2)**2+math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2
    d=6371.0088*2*math.asin(min(1,math.sqrt(a)))
    b=(math.degrees(math.atan2(math.sin(dl)*math.cos(p2),math.cos(p1)*math.sin(p2)-math.sin(p1)*math.cos(p2)*math.cos(dl)))+360)%360
    return {'distance_km':round(d,3),'distance_miles':round(d*.621371,3),'bearing_deg':round(b,2),'direction':['N','NE','E','SE','S','SW','W','NW'][int((b+22.5)//45)%8], 'distance_bucket':bucket(d)}
def normalize(raw, now, flux=None, kp=None):
    if not isinstance(raw,dict) or raw.get('invalid'): return None
    freq=number(raw.get('frequency'))
    try: dt=date(raw.get('spotTime'))
    except (ValueError,TypeError): return None
    if not raw.get('activator') or freq is None or freq <= 0 or dt>now+timedelta(minutes=5): return None
    lat,lon=number(raw.get('latitude')),number(raw.get('longitude'))
    if lat is None or lon is None or not (-90<=lat<=90 and -180<=lon<=180): lat=lon=None
    snr=re.search(r'([+-]?\d+(?:\.\d+)?)\s*dB\b',str(raw.get('comments','')),re.I)
    sid=raw.get('spotId') or hashlib.sha256(f"{raw.get('activator')}|{raw.get('reference')}|{freq}|{iso(dt)}".encode()).hexdigest()[:24]
    row={'spotId':str(sid),'activator':str(raw['activator'])[:50],'reference':str(raw.get('reference') or '')[:50], 'name':str(raw.get('name') or raw.get('parkName') or 'Unnamed park')[:300], 'frequency':freq,'band':band_for(freq),'mode':str(raw.get('mode') or 'Unknown')[:30], 'latitude':lat,'longitude':lon,'spotTime':iso(dt),'collected_at':iso(now),'snr_db':number(snr[1]) if snr else None,'source':str(raw.get('source') or 'Unknown')[:100],'flux':flux,'kp':kp,'hour_utc':dt.hour}
    row.update(geography(lat,lon) if lat is not None else dict.fromkeys(['distance_km','distance_miles','bearing_deg','direction','distance_bucket']))
    return row

def read_json(path, fallback):
    try: return json.loads(Path(path).read_text())
    except (OSError,ValueError): return fallback

def atomic_json(path, value):
    path=Path(path); path.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(mode='w',dir=path.parent,delete=False) as f:
        json.dump(value,f,allow_nan=False,separators=(',',':')); f.write('\n'); tmp=f.name
    os.replace(tmp,path)

def fetch(key):
    r=requests.get(URLS[key],timeout=25,headers={'User-Agent':'SignalScope/1.0 (public amateur radio activity explorer)'})
    r.raise_for_status(); payload=r.json()
    if not isinstance(payload,list): raise ValueError('Expected JSON array')
    return payload

def newest(payload, key, now):
    valid=[]
    for row in payload:
        if not isinstance(row,dict): continue
        n=number(row.get(key))
        try: dt=date(row.get('time_tag'))
        except (ValueError,TypeError): continue
        if n is not None and dt<=now+timedelta(minutes=5) and (0<=n<=9 if key=='kp_index' else 0<n<1000): valid.append((dt,n))
    if not valid: raise ValueError(f'No valid {key} observations')
    dt,n=max(valid)
    if now-dt>timedelta(hours=72 if key=='flux' else 3): raise ValueError(f'Stale {key} observation')
    return n,iso(dt)

def load_records(root):
    records={}
    for path in sorted((root/'data').glob('spots_*.csv')):
        with path.open(newline='') as f:
            for row in csv.DictReader(f):
                for k in ['frequency','latitude','longitude','snr_db','flux','kp','distance_km','distance_miles','bearing_deg','distance_bucket','hour_utc']: row[k]=number(row.get(k))
                for k in ['distance_bucket','hour_utc']:
                    if row[k] is not None: row[k]=int(row[k])
                records[row['spotId']]=row
    return list(records.values())

def append_records(root, rows):
    known={x['spotId'] for x in load_records(root)}
    groups={}
    for row in rows:
        if row['spotId'] in known: continue
        known.add(row['spotId']); groups.setdefault(row['spotTime'][:10],[]).append(row)
    for day,items in groups.items():
        path=root/'data'/f'spots_{day}.csv'; path.parent.mkdir(parents=True,exist_ok=True)
        old=[]
        if path.exists():
            with path.open(newline='') as f: old=list(csv.DictReader(f))
        with tempfile.NamedTemporaryFile(mode='w',dir=path.parent,delete=False,newline='') as f:
            writer=csv.DictWriter(f,fieldnames=FIELDS); writer.writeheader(); writer.writerows(old+items); tmp=f.name
        os.replace(tmp,path)

def build_history(records, coverage, now, first_observation=None):
    start=(now-timedelta(days=7)).replace(minute=0,second=0,microsecond=0)
    spots=[r for r in records if date(r['spotTime'])>=start and date(r['spotTime'])<=now]
    windows={}
    t=start
    while t<=now:
        windows[iso(t)]={'time':iso(t),'total':0,'bands':{},'buckets':{},'band_buckets':{},'modes':{},'observed':False}; t+=timedelta(minutes=30)
    for sample in coverage:
        dt=date(sample['time']); key=iso(dt.replace(minute=dt.minute//30*30,second=0,microsecond=0))
        if key in windows: windows[key]['observed']=True
    for row in spots:
        dt=date(row['spotTime']); key=iso(dt.replace(minute=dt.minute//30*30,second=0,microsecond=0)); w=windows.get(key)
        if not w: continue
        w['total']+=1
        for field,value in [('bands',row['band']),('buckets',str(row['distance_bucket'])),('band_buckets',f"{row['band']}:{row['distance_bucket']}"),('modes',row['mode'])]: w[field][value]=w[field].get(value,0)+1
    return {'generated_at':iso(now),'reference_station':STATION,'resolution_minutes':30,'coverage':coverage,'spots':spots,'windows':list(windows.values()),'first_observation':first_observation or min((x['time'] for x in coverage),default=None)}

def collect(root=ROOT, now=None, fetcher=fetch):
    now=now or datetime.now(UTC); output=root/'site/data'; old=read_json(output/'latest.json',{})
    state={'collected_at':iso(now),'solar_flux':old.get('solar_flux'),'kp':old.get('kp'),'spots':old.get('spots',[]),'sources':dict(old.get('sources',{})),'reference_station':STATION}
    attempts=read_json(root/'data/source-health.json',[])
    pota_ok=False
    for source,field,key in [('solar_flux','solar_flux','flux'),('kp','kp','kp_index'),('pota',None,None)]:
        previous=state['sources'].get(source,{})
        started=time.perf_counter()
        try:
            payload=fetcher(source)
            metadata={}
            if source=='pota':
                normalized=[normalize(r,now,state['solar_flux'],state['kp']) for r in payload]
                rows=[r for r in normalized if r]
                if payload and not rows: raise ValueError('All spot records failed validation')
                valid_count=len(rows)
                rows=list({r['spotId']:r for r in rows}.values()); state['spots']=rows; pota_ok=True
                metadata={'received_count':len(payload),'accepted_count':len(rows),'rejected_count':len(payload)-valid_count,'duplicate_count':valid_count-len(rows)}
                if metadata['rejected_count']: logging.warning('POTA rejected %s invalid rows out of %s',metadata['rejected_count'],len(payload))
            else:
                value,observed=newest(payload,key,now); state[field]=value
            state['sources'][source]={'status':'ok','last_success':iso(now),'observed_at':iso(now) if source=='pota' else observed,'url':URLS[source],**metadata}
        except Exception as exc:
            logging.warning('%s: %s',source,exc)
            state['sources'][source]={**previous,'status':'error','error':str(exc)[:200],'last_attempt':iso(now),'url':URLS[source]}
        attempts.append({'source':source,'time':iso(now),'ok':state['sources'][source]['status']=='ok','duration_ms':round((time.perf_counter()-started)*1000,2)})
    atomic_json(root/'data/source-health.json',attempts[-2000:])
    state['spot_count']=len(state['spots']); state['bands']={b:sum(s['band']==b for s in state['spots']) for b in BANDS}
    coverage=read_json(root/'data/coverage.json',[])
    if pota_ok:
        append_records(root,state['spots'])
        coverage=[c for c in coverage if c['time']!=iso(now)]+[{'time':iso(now),'flux':state['solar_flux'] if state['sources']['solar_flux']['status']=='ok' else None,'kp':state['kp'] if state['sources']['kp']['status']=='ok' else None}]
        coverage=sorted(coverage,key=lambda c:c['time'])[-20000:]
        atomic_json(root/'data/coverage.json',coverage)
    atomic_json(output/'latest.json',state)
    atomic_json(output/'history.json',build_history(load_records(root),[c for c in coverage if date(c['time'])>=now-timedelta(days=7)],now,min((c['time'] for c in coverage),default=None)))
    logging.info('Collected %s spots; sources: %s',state['spot_count'],{k:v['status'] for k,v in state['sources'].items()})
    return state

if __name__=='__main__':
    logging.basicConfig(level=logging.INFO,format='%(levelname)s %(message)s'); collect()
