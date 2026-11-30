"""Chronological, coverage-aware observed-activity likelihood model."""
import json
import logging
import math
from datetime import datetime,timedelta,timezone
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from collector.collect import ROOT,BANDS,STATION,atomic_json,read_json,date,iso,load_records

MIN_DAYS=7
MIN_COVERAGE=.7

def prepare(root):
    coverage=read_json(root/'data/coverage.json',[])
    if not coverage: return None,'No successful collections yet.'
    end=date(coverage[-1]['time']).replace(minute=0,second=0,microsecond=0)
    start=date(coverage[0]['time']).replace(minute=30 if date(coverage[0]['time']).minute>=30 else 0,second=0,microsecond=0)
    if end-start<timedelta(days=MIN_DAYS): return None,'At least seven complete days of collection are required.'
    # Limit training cost while retaining a rolling 30-day window.
    start=max(start,end-timedelta(days=30))
    samples={}
    for c in coverage:
        dt=date(c['time']); window=dt.replace(minute=dt.minute//30*30,second=0,microsecond=0)
        if start<=window<end: samples.setdefault(window,[]).append(c)
    expected=int((end-start).total_seconds()/1800)
    usable={w:cs for w,cs in samples.items() if len(cs)>=2}
    if len(usable)/max(expected,1)<MIN_COVERAGE: return None,'At least 70% of half-hour windows need two successful collections.'
    positive=set()
    for s in load_records(root):
        dt=date(s['spotTime']); w=dt.replace(minute=dt.minute//30*30,second=0,microsecond=0)
        if s['band'] in BANDS and s['distance_bucket'] is not None: positive.add((w,s['band'],int(s['distance_bucket'])))
    # Space-weather features must have been available at the START of the label window.
    cov=sorted(coverage,key=lambda c:c['time']); cursor=0; prior=None; rows=[]
    for w in sorted(usable):
        while cursor<len(cov) and date(cov[cursor]['time'])<=w:
            prior=cov[cursor]; cursor+=1
        if not prior or prior.get('flux') is None or prior.get('kp') is None or w-date(prior['time'])>timedelta(hours=2): continue
        hour=w.hour+w.minute/60
        for band in BANDS:
            for bucket in range(5):
                row={'time':iso(w),'band':band,'bucket':bucket,'hour_sin':math.sin(hour*math.tau/24),'hour_cos':math.cos(hour*math.tau/24),'flux':prior['flux']/100,'kp':prior['kp']/9,'label':int((w,band,bucket) in positive)}
                row.update({f'band_{b}':int(b==band) for b in BANDS}); row.update({f'bucket_{i}':int(i==bucket) for i in range(5)}); rows.append(row)
    if not rows: return None,'No windows with time-aligned NOAA features.'
    usable_times=sorted({r['time'] for r in rows})
    if date(usable_times[-1])-date(usable_times[0])<timedelta(days=MIN_DAYS): return None,'Seven days of usable time-aligned observations are required.'
    if len(usable_times)/max(expected,1)<MIN_COVERAGE: return None,'Time-aligned space-weather coverage is below 70%.'
    import pandas as pd
    return pd.DataFrame(rows),None

def train(root=ROOT):
    frame,reason=prepare(root)
    now=iso(datetime.now(timezone.utc))
    if reason:
        result={'status':'collecting','reason':reason,'trained_at':now,'minimum_days':MIN_DAYS,'minimum_coverage':MIN_COVERAGE}
    else:
        from sklearn.linear_model import LogisticRegression
        from sklearn.metrics import accuracy_score,brier_score_loss,precision_score,recall_score
        cutoff=date(frame.time.max()).replace(hour=0,minute=0,second=0,microsecond=0)
        train=frame[frame.time<iso(cutoff)]; test=frame[frame.time>=iso(cutoff)]
        features=[f'band_{b}' for b in BANDS]+[f'bucket_{i}' for i in range(5)]+['hour_sin','hour_cos','flux','kp']
        if len(train)==0 or len(test)==0 or train.label.nunique()<2:
            result={'status':'collecting','reason':'Chronological split needs training labels of both classes and a final-day holdout.','minimum_days':MIN_DAYS}
        else:
            estimator=LogisticRegression(max_iter=2000,random_state=7).fit(train[features],train.label)
            probs=estimator.predict_proba(test[features])[:,1]
            rates=train.groupby(['band','bucket']).label.mean(); global_rate=float(train.label.mean())
            baseline=[rates.get((r.band,r.bucket),global_rate) for r in test.itertuples()]
            def metrics(p):
                predictions=[int(x>=.5) for x in p]
                return {'accuracy':float(accuracy_score(test.label,predictions)),'brier_score':float(brier_score_loss(test.label,p)),'precision':float(precision_score(test.label,predictions,zero_division=0)),'recall':float(recall_score(test.label,predictions,zero_division=0)),'test_samples':len(test)}
            result={'status':'ready','version':1,'trained_at':now,'training_period':[train.time.min(),train.time.max()],'evaluation_period':[test.time.min(),test.time.max()],'training_samples':len(train),'test_samples':len(test),'metrics':metrics(probs),'baseline_metrics':metrics(baseline),'coefficients':estimator.coef_[0].tolist(),'intercept':float(estimator.intercept_[0]),'feature_order':features,'encoding':{'bands':list(BANDS),'buckets':list(range(5)),'flux_divisor':100,'kp_divisor':9},'reference_station':STATION,'minimum_days':MIN_DAYS,'minimum_coverage':MIN_COVERAGE,'caveat':'Observed POTA activity, not guaranteed propagation. Distance features are relative to Troy; estimates are shown only within 50 km of that reference station.'}
    atomic_json(root/'model/results.json',result); atomic_json(root/'site/data/model.json',result)
    logging.info('%s',result.get('reason') or result['metrics']); return result

if __name__=='__main__':
    logging.basicConfig(level=logging.INFO); train()
