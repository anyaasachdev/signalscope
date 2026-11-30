"""Reproducible local query benchmark. Synthetic scale is labelled explicitly."""
import argparse
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import platform
import statistics
import sys
import tempfile
import time
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from backend.server import Archive, ROOT

def measure(archive, iterations):
    durations=[]
    for i in range(iterations):
        start=time.perf_counter()
        page=archive.query({'band':['20m','40m','10m'][i%3],'limit':'50'})
        if page['next_cursor']:
            archive.query({'band':['20m','40m','10m'][i%3],'limit':'50','cursor':page['next_cursor']})
        durations.append((time.perf_counter()-start)*1000)
    ordered=sorted(durations)
    with archive.connect() as db:
        plan=[r[3] for r in db.execute('EXPLAIN QUERY PLAN SELECT time,id,payload FROM spots WHERE band=? ORDER BY time DESC,id DESC LIMIT 51',('20m',))]
    return {'rows':archive.metrics()['archive_rows'],'iterations':iterations,'operation':'Fetch a band page and, when present, its next keyset page; JSON decode included','p50_ms':round(statistics.median(durations),3),'p95_ms':round(ordered[min(len(ordered)-1,int(len(ordered)*.95))],3),'query_plan':plan}

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--rows',type=int,default=100000);parser.add_argument('--iterations',type=int,default=200);parser.add_argument('--output',default='docs/benchmark-results.json');args=parser.parse_args()
    if not 1<=args.rows<=1000000 or not 1<=args.iterations<=10000:parser.error('Rows 1..1000000, iterations 1..10000')
    report={'measured_at':datetime.now(timezone.utc).isoformat(),'python':platform.python_version(),'platform':platform.platform(),'scope':'Local SQLite query time, not network latency, traffic capacity or production performance.'}
    with tempfile.TemporaryDirectory() as directory:
        # Copy actual records into a temporary database so the benchmark is read-only to the project archive.
        actual=Archive(ROOT,database=Path(directory)/'actual.sqlite3')
        report['actual_collected_data']=measure(actual,args.iterations)
        root=Path(directory)/'synthetic';(root/'site/data').mkdir(parents=True)
        scaled=Archive(root)
        base=datetime(2026,1,1,tzinfo=timezone.utc)
        def rows():
            for i in range(args.rows):
                stamp=(base+timedelta(seconds=i)).isoformat().replace('+00:00','Z');band=['20m','40m','10m'][i%3];park=f'TEST-{i%1000:04}'
                payload={'spotId':f'synthetic-{i}','spotTime':stamp,'activator':'BENCHMARK','reference':park,'band':band,'mode':'CW'}
                yield (payload['spotId'],stamp,band,'CW',park,json.dumps(payload))
        with scaled.connect() as db:db.executemany('INSERT INTO spots VALUES (?,?,?,?,?,?)',rows())
        report['synthetic_scale_test']=measure(scaled,args.iterations)
    path=Path(args.output);path.parent.mkdir(parents=True,exist_ok=True);path.write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report,indent=2))
