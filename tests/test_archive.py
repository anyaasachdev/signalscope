import json
import csv
from functools import partial
from http.server import ThreadingHTTPServer
import threading
from urllib.request import urlopen,Request
from urllib.error import HTTPError
from pathlib import Path
import tempfile
import unittest
from backend.server import Archive,Handler

class ArchiveTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.root=Path(self.tmp.name)
        (self.root/'site/data').mkdir(parents=True)
        self.rows=[{'spotId':str(i),'spotTime':f'2026-11-29T12:{i:02}:00Z','activator':'TEST','reference':'US-0001' if i%2 else 'US-0002','band':'20m' if i%2 else '40m','mode':'CW'} for i in range(8)]
        (self.root/'site/data/history.json').write_text(json.dumps({'spots':self.rows}))
        self.archive=Archive(self.root)
    def tearDown(self):self.tmp.cleanup()
    def test_keyset_pages_are_ordered_and_disjoint(self):
        first=self.archive.query({'limit':'3'});second=self.archive.query({'limit':'3','cursor':first['next_cursor']})
        self.assertEqual([s['spotId'] for s in first['spots']],['7','6','5'])
        self.assertEqual([s['spotId'] for s in second['spots']],['4','3','2'])
    def test_combined_filters_and_dates(self):
        result=self.archive.query({'band':'20m','park':'US-0001','start':'2026-11-29T12:02:00Z','end':'2026-11-29T12:06:00Z'})
        self.assertEqual([s['spotId'] for s in result['spots']],['5','3'])
        self.assertEqual(self.archive.query({'park':"' OR 1=1 --"})['spots'],[])
    def test_limits_dates_cursor_and_unknown_fields_rejected(self):
        for params in [{'limit':'0'},{'limit':'201'},{'limit':'x'},{'start':'yesterday'},{'start':'2026-01-01'},{'cursor':'[1,2]'},{'bad':'x'}]:
            with self.assertRaises((ValueError,TypeError)):self.archive.query(params)
    def test_sync_deduplicates_and_preserves_older_archive(self):
        (self.root/'site/data/history.json').write_text(json.dumps({'spots':self.rows[-1:]}))
        self.archive.query({})
        self.assertEqual(self.archive.metrics()['archive_rows'],8)
        self.archive.sync()
        self.assertEqual(self.archive.metrics()['archive_rows'],8)
    def test_csv_history_beyond_the_static_window_is_indexed(self):
        (self.root/'data').mkdir(exist_ok=True)
        with (self.root/'data/spots_2025-01-01.csv').open('w',newline='') as f:
            writer=csv.DictWriter(f,fieldnames=['spotId','spotTime','band','mode','reference','frequency'])
            writer.writeheader();writer.writerow({'spotId':'old','spotTime':'2025-01-01T00:00:00Z','band':'20m','mode':'CW','reference':'US-OLD','frequency':'14010'})
        result=self.archive.query({'park':'US-OLD'})
        self.assertEqual(result['spots'][0]['frequency'],14010)
        self.assertEqual(self.archive.metrics()['archive_rows'],9)

    def test_http_contract_and_invalid_requests(self):
        server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,archive=self.archive))
        worker=threading.Thread(target=server.serve_forever,daemon=True);worker.start()
        origin=f'http://127.0.0.1:{server.server_port}'
        try:
            with urlopen(origin+'/api/history?band=20m&limit=2') as response:
                result=json.load(response)
                self.assertEqual(len(result['spots']),2)
                self.assertEqual(response.headers['Cache-Control'],'no-store')
            with urlopen(Request(origin+'/api/health',headers={'Origin':'http://localhost:8000'})) as response:self.assertEqual(response.headers['Access-Control-Allow-Origin'],'http://localhost:8000')
            with urlopen(Request(origin+'/api/health',headers={'Origin':'https://example.com'})) as response:self.assertIsNone(response.headers.get('Access-Control-Allow-Origin'))
            for path,status in [('/api/history?limit=500',400),('/api/history?limit=1&limit=2',400),('/api/missing',404)]:
                with self.assertRaises(HTTPError) as error:urlopen(origin+path)
                self.assertEqual(error.exception.code,status)
                error.exception.close()
            with urlopen(origin+'/api/metrics') as response:self.assertGreaterEqual(json.load(response)['http_requests_measured'],4)
        finally:
            server.shutdown();server.server_close();worker.join()

    def test_health_never_invents_monitoring_samples(self):
        health=self.archive.health()
        self.assertFalse(health['sources']['pota']['fresh'])
        self.assertEqual(health['sources']['pota']['recorded_attempts'],0)

if __name__=='__main__':unittest.main()
