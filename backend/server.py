"""Standard-library HTTP service: static UI, indexed history and source monitoring."""
import argparse
import csv
from collections import deque
from contextlib import contextmanager
import logging
from datetime import datetime, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sqlite3
import threading
import time
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parents[1]

class Archive:
    def __init__(self, root=ROOT, database=None):
        self.root = Path(root)
        self.database = str(database or self.root / 'data/archive.sqlite3')
        Path(self.database).parent.mkdir(parents=True, exist_ok=True)
        self.lock = threading.RLock()
        self.signature = None
        self.timings = deque(maxlen=1000)
        with self.connect() as db:
            db.execute('PRAGMA journal_mode=WAL')
            db.execute('CREATE TABLE IF NOT EXISTS spots (id TEXT PRIMARY KEY, time TEXT NOT NULL, band TEXT, mode TEXT, park TEXT, payload TEXT NOT NULL)')
            for name, columns in [('time','time DESC,id DESC'), ('band','band,time DESC,id DESC'), ('park','park,time DESC,id DESC'), ('mode','mode,time DESC,id DESC')]:
                db.execute(f'CREATE INDEX IF NOT EXISTS spots_{name} ON spots({columns})')
        self.sync()

    @contextmanager
    def connect(self):
        db=sqlite3.connect(self.database, timeout=10)
        try:
            with db:
                yield db
        finally:
            db.close()

    def sync(self):
        csv_paths=sorted((self.root/'data').glob('spots_*.csv'))
        paths = [*csv_paths,self.root/'site/data/history.json', self.root/'site/data/latest.json']
        signature = tuple((p.stat().st_mtime_ns, p.stat().st_size) if p.exists() else None for p in paths)
        with self.lock:
            if signature == self.signature:
                return
            rows = {}
            for path in paths:
                try:
                    if path.suffix=='.csv':
                        with path.open(newline='') as stream:records=list(csv.DictReader(stream))
                        for row in records:
                            for key in ('frequency','latitude','longitude','snr_db','flux','kp','distance_km','distance_miles','bearing_deg','distance_bucket','hour_utc'):
                                try:row[key]=float(row[key]) if row.get(key) else None
                                except (ValueError,TypeError):row[key]=None
                    else:
                        records=json.loads(path.read_text()).get('spots', [])
                    for row in records:
                        if row.get('spotId') and row.get('spotTime'):
                            rows[str(row['spotId'])] = row
                except (OSError, ValueError, TypeError):
                    continue
            with self.connect() as db:
                db.executemany('INSERT INTO spots VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,time=excluded.time,band=excluded.band,mode=excluded.mode,park=excluded.park', [(key,row['spotTime'],row.get('band'),row.get('mode'),row.get('reference'),json.dumps(row,allow_nan=False)) for key,row in rows.items()])
            self.signature = signature

    def query(self, params):
        self.sync()
        allowed = {'band','mode','park','start','end','limit','cursor'}
        if set(params)-allowed:
            raise ValueError('Unknown query parameter')
        limit = int(params.get('limit','50'))
        if not 1 <= limit <= 200:
            raise ValueError('limit must be between 1 and 200')
        conditions, values = [], []
        for key in ('band','mode','park'):
            if params.get(key):
                if len(params[key]) > 100:
                    raise ValueError('Filter too long')
                conditions.append(key+' = ?'); values.append(params[key])
        for key, op in [('start','>='),('end','<=')]:
            if params.get(key):
                dt = datetime.fromisoformat(params[key].replace('Z','+00:00'))
                if dt.tzinfo is None:
                    raise ValueError('Dates require a timezone')
                stamp = dt.astimezone(timezone.utc).isoformat().replace('+00:00','Z')
                conditions.append('time '+op+' ?'); values.append(stamp)
        if params.get('cursor'):
            decoded=json.loads(params['cursor'])
            if not isinstance(decoded,list) or len(decoded)!=2:raise ValueError('Invalid cursor')
            stamp, identifier = decoded
            if not isinstance(stamp,str) or not isinstance(identifier,str):
                raise ValueError('Invalid cursor')
            conditions.append('(time,id) < (?,?)'); values.extend([stamp,identifier])
        where = ' WHERE '+' AND '.join(conditions) if conditions else ''
        sql = 'SELECT time,id,payload FROM spots'+where+' ORDER BY time DESC,id DESC LIMIT ?'
        with self.connect() as db:
            rows = db.execute(sql, values+[limit+1]).fetchall()
        selected = rows[:limit]
        return {'spots':[json.loads(r[2]) for r in selected], 'next_cursor':json.dumps(list(selected[-1][:2])) if len(rows)>limit else None, 'limit':limit, 'order':'spotTime DESC, spotId DESC'}

    @staticmethod
    def observation_fresh(state,key,now):
        try:
            observed=datetime.fromisoformat(state.get('observed_at',state.get('last_success','')).replace('Z','+00:00'))
            age=(now-observed).total_seconds()
            return -300<=age<=({'solar_flux':72*3600,'kp':3*3600}.get(key,1200))
        except (ValueError,TypeError):
            return False

    def health(self):
        try:
            latest = json.loads((self.root/'site/data/latest.json').read_text())
        except (OSError,ValueError):
            latest = {}
        try:
            attempts = json.loads((self.root/'data/source-health.json').read_text())
        except (OSError,ValueError):
            attempts = []
        now = datetime.now(timezone.utc)
        sources = {}
        for key in ('pota','solar_flux','kp'):
            state = latest.get('sources',{}).get(key,{})
            try:
                age = max(0,(now-datetime.fromisoformat(state['last_success'].replace('Z','+00:00'))).total_seconds())
            except (KeyError,ValueError,TypeError):
                age = None
            samples = [a for a in attempts if a.get('source')==key]
            sources[key] = {**state,'age_seconds':age,'fresh':state.get('status')=='ok' and age is not None and age<=1200 and self.observation_fresh(state,key,now),'recorded_attempts':len(samples),'successful_attempts':sum(a.get('ok') is True for a in samples),'last_attempt_ms':samples[-1].get('duration_ms') if samples else None}
        return {'checked_at':now.isoformat(),'sources':sources,'scope':'Collector attempts on this installation; browser fetches are separate.'}

    def metrics(self):
        samples = sorted(self.timings)
        with self.connect() as db:
            count = db.execute('SELECT COUNT(*) FROM spots').fetchone()[0]
        return {'archive_rows':count,'http_requests_measured':len(samples),'http_p95_ms':round(samples[min(len(samples)-1,int(len(samples)*.95))],3) if samples else None,'measurement':'Last 1000 API requests, handler time on this process. Network time excluded.'}

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, archive, **kwargs):
        self.archive = archive
        super().__init__(*args, directory=str(archive.root/'site'), **kwargs)

    def do_GET(self):
        parsed = urlsplit(self.path)
        if not parsed.path.startswith('/api/'):
            return super().do_GET()
        start = time.perf_counter()
        try:
            if len(parsed.query)>4096:
                raise ValueError('Query too long')
            raw = parse_qs(parsed.query,keep_blank_values=True)
            if any(len(v)!=1 for v in raw.values()):
                raise ValueError('Repeated query parameter')
            params = {k:v[0] for k,v in raw.items()}
            routes = {'/api/history':lambda:self.archive.query(params),'/api/health':self.archive.health,'/api/metrics':self.archive.metrics}
            if parsed.path not in routes:
                return self.respond(404,{'error':'Unknown API route'})
            self.respond(200,routes[parsed.path]())
        except (ValueError,TypeError,IndexError,OverflowError):
            self.respond(400,{'error':'Invalid filters. Use timezone-qualified dates, limit 1..200, and a returned cursor.'})
        except (OSError,sqlite3.Error):
            self.respond(503,{'error':'Archive temporarily unavailable'})
        finally:
            self.archive.timings.append((time.perf_counter()-start)*1000)

    def respond(self,status,payload):
        encoded = json.dumps(payload,allow_nan=False).encode()
        self.send_response(status)
        self.send_header('Content-Type','application/json; charset=utf-8')
        self.send_header('Cache-Control','no-store')
        origin=self.headers.get('Origin')
        if origin in {'http://localhost:8000','http://127.0.0.1:8000'}:
            self.send_header('Access-Control-Allow-Origin',origin)
            self.send_header('Vary','Origin')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Length',str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=8001)
    parser.add_argument('--collect',action='store_true',help='Collect real POTA/NOAA data on startup and every 10 minutes')
    args=parser.parse_args()
    archive=Archive()
    if args.collect:
        def poll():
            from collector.collect import collect
            while True:
                try:
                    collect()
                    archive.sync()
                except Exception:
                    logging.exception('Collector cycle failed; retaining last successful archive')
                time.sleep(600)
        threading.Thread(target=poll,daemon=True,name='pota-collector').start()
    server=ThreadingHTTPServer(('127.0.0.1',args.port),partial(Handler,archive=archive))
    print(f'SignalScope: http://localhost:{args.port}',flush=True)
    server.serve_forever()
