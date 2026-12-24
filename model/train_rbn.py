"""Train a separately labelled CW activity model from official RBN daily archives."""
import argparse
import csv
from datetime import datetime,timedelta,timezone
import hashlib
import io
import json
import math
from pathlib import Path
import sys
import zipfile
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import requests
from collector.collect import ROOT,atomic_json

BANDS=['160m','80m','40m','30m','20m','17m','15m','12m','10m']
THRESHOLD=10

def features(band,stamp):
    hour=stamp.hour+stamp.minute/60
    clock=[math.sin(hour*math.tau/24),math.cos(hour*math.tau/24),math.sin(hour*math.tau/12),math.cos(hour*math.tau/12)]
    weekend=int(stamp.weekday()>=5)
    return [int(band==b) for b in BANDS]+clock+[weekend]+[v*int(band==b) for b in BANDS for v in clock+[weekend]]

def aggregate_archive(path,day):
    groups={(slot,b):set() for slot in range(48) for b in BANDS}
    first=last=None;scanned=accepted=0;minutes=set()
    na_minutes={slot:set() for slot in range(48)};receivers={slot:set() for slot in range(48)}
    with zipfile.ZipFile(path) as archive:
        names=[n for n in archive.namelist() if n.endswith('.csv')]
        if len(names)!=1:raise ValueError('Expected one CSV archive member')
        if archive.getinfo(names[0]).file_size>1800000000:raise ValueError('Archive too large')
        with archive.open(names[0]) as raw:
            reader=csv.DictReader(io.TextIOWrapper(raw,encoding='utf-8-sig'))
            if not {'date','band','dx','callsign','de_cont','tx_mode'}.issubset(reader.fieldnames or []):raise ValueError('RBN columns changed')
            for row in reader:
                scanned+=1
                try:stamp=datetime.fromisoformat(row['date']).replace(tzinfo=timezone.utc)
                except (ValueError,TypeError):continue
                if stamp.date().isoformat()!=day:continue
                first=stamp if first is None else min(first,stamp);last=stamp if last is None else max(last,stamp)
                minutes.add(stamp.hour*60+stamp.minute)
                if row['de_cont']!='NA' or row['tx_mode']!='CW' or row['band'] not in BANDS or not row['dx']:continue
                accepted+=1;slot=stamp.hour*2+stamp.minute//30
                na_minutes[slot].add(stamp.minute);receivers[slot].add(row['callsign'])
                groups[(slot,row['band'])].add(row['dx'].strip().upper())
    if first is None or first.hour!=0 or last.hour!=23 or len(minutes)<1400:raise ValueError('Incomplete daily archive; refusing to create quiet labels')
    if any(len(na_minutes[s])<25 or len(receivers[s])<3 for s in range(48)):raise ValueError('North American receiver coverage is incomplete')
    return {'coverage_version':2,'na_windows_covered':48,'date':day,'source':f'https://data.reversebeacon.net/rbn_history/{day.replace("-","")}.zip','sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'scanned_rows':scanned,'accepted_cw_na_reports':accepted,'covered_minutes':len(minutes),'windows':[{'slot':slot,'band':band,'unique_callsigns':len(calls)} for (slot,band),calls in groups.items()]}

def download_day(day,root=ROOT):
    output=root/'data/rbn'/f'{day}.json'
    if output.exists():
        saved=json.loads(output.read_text())
        if saved.get('coverage_version')==2:return saved
    cache=root/'.cache/rbn';cache.mkdir(parents=True,exist_ok=True)
    filename=day.replace('-','')+'.zip';path=cache/filename
    if not path.exists():
        print(f'Downloading {day}',flush=True)
        temporary=path.with_suffix('.part')
        try:
            with requests.get('https://data.reversebeacon.net/rbn_history/'+filename,stream=True,timeout=(15,60)) as response:
                response.raise_for_status();size=0
                with temporary.open('wb') as stream:
                    for chunk in response.iter_content(1024*1024):
                        size+=len(chunk)
                        if size>110000000:raise ValueError('Daily archive exceeds download cap')
                        stream.write(chunk)
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)
    result=aggregate_archive(path,day);atomic_json(output,result)
    print(f'{day}: {result["scanned_rows"]:,} reports scanned, {result["covered_minutes"]} minutes covered',flush=True)
    return result

def baseline_fit(rows):
    groups={};bands={}
    for row in rows:
        key=(row['band'],row['stamp'].hour*2+row['stamp'].minute//30)
        groups.setdefault(key,[]).append(row['label']);bands.setdefault(row['band'],[]).append(row['label'])
    rates={b:sum(y)/len(y) for b,y in bands.items()}
    return {key:(sum(y)+2*rates[key[0]])/(len(y)+2) for key,y in groups.items()}

def fit(daily,root=ROOT):
    import numpy as np
    from sklearn.linear_model import LogisticRegression
    from sklearn.metrics import brier_score_loss,accuracy_score,precision_score,recall_score
    daily=sorted(daily,key=lambda d:d['date'])
    if len(daily)<12:raise ValueError('Need twelve complete days')
    rows=[]
    for day in daily:
        midnight=datetime.fromisoformat(day['date']).replace(tzinfo=timezone.utc)
        for window in day['windows']:
            stamp=midnight+timedelta(minutes=30*window['slot'])
            rows.append({'stamp':stamp,'band':window['band'],'label':int(window['unique_callsigns']>=THRESHOLD)})
    dates=[d['date'] for d in daily];train=[r for r in rows if r['stamp'].date().isoformat()<dates[-4]];validation=[r for r in rows if dates[-4]<=r['stamp'].date().isoformat()<dates[-2]];test=[r for r in rows if r['stamp'].date().isoformat()>=dates[-2]]
    def xy(part):return np.array([features(r['band'],r['stamp']) for r in part]),np.array([r['label'] for r in part])
    x,y=xy(train);vx,vy=xy(validation);tx,ty=xy(test)
    if len(set(y))<2:raise ValueError('Both training classes required')
    candidates=[]
    for c in [.1,1,10]:
        estimator=LogisticRegression(C=c,max_iter=2000,random_state=7).fit(x,y)
        score=brier_score_loss(vy,estimator.predict_proba(vx)[:,1]);candidates.append((float(score),c))
    validation_brier,best_c=min(candidates)
    final=LogisticRegression(C=best_c,max_iter=2000,random_state=7).fit(*xy(train+validation))
    probs=final.predict_proba(tx)[:,1]
    baseline=baseline_fit(train+validation);base=[baseline[(r['band'],r['stamp'].hour*2+r['stamp'].minute//30)] for r in test]
    def metrics(p):
        predicted=np.array(p)>=.5
        return {'brier':float(brier_score_loss(ty,p)),'accuracy':float(accuracy_score(ty,predicted)),'precision':float(precision_score(ty,predicted,zero_division=0)),'recall':float(recall_score(ty,predicted,zero_division=0))}
    measured,comparison=metrics(probs),metrics(base)
    result={'version':1,'status':'ready' if measured['brier']<comparison['brier'] else 'evaluated','target':f'At least {THRESHOLD} distinct CW callsigns reported by North American RBN receivers in a half-hour','source':'Reverse Beacon Network daily raw archives','source_url':'https://www.reversebeacon.net/raw_data/','bands':BANDS,'threshold':THRESHOLD,'trained_at':datetime.now(timezone.utc).isoformat(),'training_period':[dates[0],dates[-3]],'validation_period':[dates[-4],dates[-3]],'evaluation_period':[dates[-2],dates[-1]],'complete_days':len(daily),'training_samples':len(train)+len(validation),'test_samples':len(test),'test_positive_rate':float(np.mean(ty)),'metrics':measured,'baseline_metrics':comparison,'baseline':'Smoothed band-and-half-hour historical rate; fitted without the two held-out days','selected_C':best_c,'validation_brier':validation_brier,'coefficients':final.coef_[0].tolist(),'intercept':float(final.intercept_[0]),'feature_version':1,'scanned_reports':sum(d['scanned_rows'] for d in daily),'accepted_cw_na_reports':sum(d['accepted_cw_na_reports'] for d in daily),'daily_sources':[{'date':d['date'],'url':d['source'],'sha256':d['sha256'],'covered_minutes':d['covered_minutes'],'na_windows_covered':d['na_windows_covered']} for d in daily],'caveat':'Historical CW reporting patterns across North American RBN receivers. Not a POTA activation forecast, station-specific reception estimate, or propagation guarantee. Reporting depends on operator activity and receiver coverage.'}
    probes=[('20m',test[0]['stamp']),('40m',test[-1]['stamp']),('10m',test[len(test)//2]['stamp'])]
    result['reference_predictions']=[{'band':b,'time':stamp.isoformat(),'probability':float(final.predict_proba(np.array([features(b,stamp)]))[0,1])} for b,stamp in probes]
    atomic_json(root/'site/data/rbn-model.json',result);atomic_json(root/'model/rbn-results.json',result)
    print(json.dumps({k:result[k] for k in ['status','training_samples','test_samples','metrics','baseline_metrics','scanned_reports']},indent=2),flush=True)
    return result

def collect_complete_days(end,count,loader,max_lookback=None):
    """Walk back from end and keep the newest `count` days with full receiver coverage.
    A day with a gap in North American coverage is skipped instead of stopping the run."""
    max_lookback=max_lookback or count*2
    kept=[]
    for offset in range(max_lookback):
        day=(end-timedelta(days=offset)).isoformat()
        try:
            kept.append(loader(day))
        except ValueError as error:
            if 'coverage' not in str(error):raise
            print(f'{day}: skipped ({error})',flush=True)
        if len(kept)==count:break
    if len(kept)<count:raise ValueError(f'Only {len(kept)} complete days in the last {max_lookback} days')
    return sorted(kept,key=lambda d:d['date'])

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--end',default=(datetime.now(timezone.utc).date()-timedelta(days=3)).isoformat());parser.add_argument('--days',type=int,default=12);args=parser.parse_args()
    if not 12<=args.days<=30:parser.error('Use 12..30 complete days')
    end=datetime.fromisoformat(args.end).date()
    if end>=datetime.now(timezone.utc).date():parser.error('Only completed past dates are accepted')
    fit(collect_complete_days(end,args.days,download_day))
