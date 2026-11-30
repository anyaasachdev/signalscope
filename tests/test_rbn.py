import csv
from datetime import datetime,timezone
import io
from pathlib import Path
import tempfile
import unittest
import zipfile
from model.train_rbn import aggregate_archive,features

class HistoricalModelTests(unittest.TestCase):
    def archive(self,path,na=True):
        text=io.StringIO();writer=csv.DictWriter(text,fieldnames=['date','band','dx','callsign','de_cont','tx_mode']);writer.writeheader()
        for minute in range(1440):
            for receiver in range(3):
                writer.writerow({'date':f'2026-11-20 {minute//60:02}:{minute%60:02}:00','band':'20m','dx':'SAME-CALL','callsign':f'RX{receiver}','de_cont':'NA' if na else 'EU','tx_mode':'CW'})
        with zipfile.ZipFile(path,'w') as z:z.writestr('day.csv',text.getvalue())
    def test_duplicate_reports_do_not_inflate_distinct_callsigns(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'day.zip';self.archive(path)
            data=aggregate_archive(path,'2026-11-20')
            self.assertEqual(data['na_windows_covered'],48)
            self.assertEqual(next(w for w in data['windows'] if w['slot']==0 and w['band']=='20m')['unique_callsigns'],1)
            self.assertEqual(next(w for w in data['windows'] if w['slot']==0 and w['band']=='10m')['unique_callsigns'],0)
    def test_global_reporting_does_not_substitute_for_na_receiver_coverage(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'day.zip';self.archive(path,na=False)
            with self.assertRaisesRegex(ValueError,'receiver coverage'):aggregate_archive(path,'2026-11-20')
    def test_feature_count_and_weekend_are_consistent(self):
        saturday=datetime(2026,11,28,12,tzinfo=timezone.utc)
        self.assertEqual(len(features('20m',saturday)),59)
        self.assertEqual(features('20m',saturday)[13],1)
