import json
from pathlib import Path
import tempfile
import unittest
from datetime import datetime,timedelta,timezone
from collector.collect import normalize,collect,load_records,band_for,newest,iso,read_json
from model.train import train,prepare
NOW=datetime(2026,11,28,22,0,tzinfo=timezone.utc)
def payload(source):
    return [{'spotId':123,'activator':'TEST','frequency':'14074','spotTime':iso(NOW-timedelta(minutes=1)),'latitude':42,'longitude':-74,'comments':'RBN -18 dB','source':'RBN','mode':'FT8','reference':'US-1234','name':'Test park'}] if source=='pota' else [{'time_tag':iso(NOW), 'flux':150,'kp_index':2}]
class CollectorTests(unittest.TestCase):
    def test_validation(self):
        r=normalize(payload('pota')[0],NOW);self.assertEqual(r['snr_db'],-18);self.assertEqual(r['band'],'20m')
        self.assertIsNone(normalize({},NOW));self.assertEqual(band_for('nan'),'Other');self.assertEqual(band_for(None),'Other');self.assertEqual(band_for(7000),'40m')
        r=normalize({**payload('pota')[0],'latitude':None,'comments':''},NOW);self.assertIsNone(r['distance_km']);self.assertIsNone(r['snr_db'])
    def test_recovery_dedup_and_history(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);collect(root,NOW,payload);collect(root,NOW+timedelta(minutes=10),payload)
            self.assertEqual(len(load_records(root)),1)
            old=json.loads((root/'site/data/latest.json').read_text())
            def failure(source):raise RuntimeError('offline')
            new=collect(root,NOW+timedelta(minutes=20),failure)
            self.assertEqual(new['spots'],old['spots']);self.assertEqual(new['sources']['pota']['status'],'error')
            attempts=read_json(root/'data/source-health.json',[])
            self.assertEqual(len(attempts),9)
            self.assertTrue(all(a['duration_ms']>=0 for a in attempts))
            self.assertTrue(all(not a['ok'] for a in attempts[-3:]))
            self.assertEqual(sum(a['ok'] for a in attempts),6)
            history=json.loads((root/'site/data/history.json').read_text());self.assertEqual(sum(w['total'] for w in history['windows']),1);self.assertTrue(any(not w['observed'] for w in history['windows']))
    def test_invalid_response_retains_good_snapshot(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);collect(root,NOW,payload)
            result=collect(root,NOW,lambda source:[{}]);self.assertEqual(len(result['spots']),1);self.assertEqual(result['sources']['pota']['status'],'error')
    def test_successful_empty_response_is_not_failure(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);collect(root,NOW,payload)
            result=collect(root,NOW,lambda s:[] if s=='pota' else payload(s));self.assertEqual(result['spots'],[]);self.assertEqual(result['sources']['pota']['status'],'ok')
    def test_newest_valid_environmental_record(self):
        n,stamp=newest([{'time_tag':iso(NOW),'flux':150},{'time_tag':iso(NOW+timedelta(days=1)),'flux':200}], 'flux',NOW);self.assertEqual(n,150)
    def test_insufficient_model_no_fabrication(self):
        with tempfile.TemporaryDirectory() as d:
            result=train(Path(d));self.assertEqual(result['status'],'collecting');self.assertNotIn('coefficients',result)
class TrainingTests(unittest.TestCase):
    def test_coverage_gate_and_chronological_training(self):
        try: import pandas,sklearn
        except ImportError:self.skipTest('pandas/scikit-learn unavailable in this environment')
        import csv
        from collector.collect import atomic_json,FIELDS
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);start=NOW-timedelta(days=9);coverage=[];spots=[]
            # Synthetic fixtures exist only in the temporary test directory.
            for i in range(9*24*6+1):
                t=start+timedelta(minutes=10*i);coverage.append({'time':iso(t),'flux':145,'kp':2})
                if i%7==0:spots.append(normalize({**payload('pota')[0],'spotId':i+1,'spotTime':iso(t)},t,145,2))
            atomic_json(root/'data/coverage.json',coverage)
            p=root/'data/spots_fixture.csv'
            with p.open('w',newline='') as f:
                w=csv.DictWriter(f,fieldnames=FIELDS);w.writeheader();w.writerows(spots)
            result=train(root);self.assertEqual(result['status'],'ready');self.assertLess(result['training_period'][1],result['evaluation_period'][0]);self.assertGreater(result['test_samples'],0);self.assertEqual(len(result['feature_order']),len(result['coefficients']))
            atomic_json(root/'data/coverage.json',coverage[::12]);frame,reason=prepare(root);self.assertIsNone(frame);self.assertIn('70%',reason)

class HistoryRegressionTests(unittest.TestCase):
    def test_seven_day_view_retains_original_collection_start(self):
        from collector.collect import atomic_json
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);start=NOW-timedelta(days=9)
            atomic_json(root/'data/coverage.json',[{'time':iso(start),'flux':150,'kp':2}])
            collect(root,NOW,payload)
            history=read_json(root/'site/data/history.json',{})
            self.assertEqual(history['first_observation'],iso(start))
            self.assertTrue(all(c['time']!=iso(start) for c in history['coverage']))
    def test_csv_roundtrip_preserves_integer_bucket_aggregation(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);collect(root,NOW,payload)
            record=load_records(root)[0];self.assertIsInstance(record['distance_bucket'],int)
            history=read_json(root/'site/data/history.json',{})
            active=[w for w in history['windows'] if w['total']][0]
            self.assertIn(str(record['distance_bucket']),active['buckets'])
            self.assertNotIn(str(float(record['distance_bucket'])),active['buckets'])
    def test_extreme_snr_and_boolean_frequency_are_not_numeric_observations(self):
        raw={**payload('pota')[0],'comments':('9'*400)+' dB'}
        self.assertIsNone(normalize(raw,NOW)['snr_db'])
        self.assertIsNone(normalize({**raw,'frequency':True},NOW))

class FeedAccountingTests(unittest.TestCase):
    def test_every_returned_row_is_accounted_for(self):
        valid=payload('pota')[0]
        rows=[valid,valid,{**valid,'frequency':'bad'},{**valid,'spotId':124,'latitude':None}]
        with tempfile.TemporaryDirectory() as d:
            result=collect(Path(d),NOW,lambda source:rows if source=='pota' else payload(source))
            source=result['sources']['pota']
            self.assertEqual(source['received_count'],4)
            self.assertEqual(source['accepted_count'],2)
            self.assertEqual(source['rejected_count'],1)
            self.assertEqual(source['duplicate_count'],1)
            self.assertEqual(source['received_count'],source['accepted_count']+source['rejected_count']+source['duplicate_count'])
            self.assertEqual(len(result['spots']),2)
            self.assertIsNone(result['spots'][1]['latitude'])

if __name__=='__main__':unittest.main()
