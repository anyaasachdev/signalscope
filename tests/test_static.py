"""Check the frontend contract without requiring a browser or network."""
from html.parser import HTMLParser
from pathlib import Path
import json
import re
import unittest
from urllib.parse import urlsplit
ROOT=Path(__file__).resolve().parents[1]
class Document(HTMLParser):
    def __init__(self): super().__init__();self.ids=[];self.local=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if 'id' in a:self.ids.append(a['id'])
        for k in ['src','href']:
            path=a.get(k,'')
            if path and not path.startswith(('https:','#','mailto:')):self.local.append(path)
class StaticTests(unittest.TestCase):
    def test_controls_assets_and_data_contract(self):
        doc=Document();doc.feed((ROOT/'site/index.html').read_text())
        self.assertEqual(len(doc.ids),len(set(doc.ids)))
        for identifier in re.findall(r"\$\('([^']+)'\)",(ROOT/'site/app.js').read_text()):self.assertIn(identifier,doc.ids)
        for path in doc.local:self.assertTrue((ROOT/'site'/urlsplit(path).path).is_file(),path)
        for name in ['latest','history','model']:self.assertIsInstance(json.loads((ROOT/f'site/data/{name}.json').read_text()),dict)
        app=(ROOT/'site/app.js').read_text();self.assertNotIn('api.pota.app',app)
    def test_no_invalid_hex_colors(self):
        for value in re.findall(r'#[0-9a-fA-F]+(?=[;,\s)])',(ROOT/'site/style.css').read_text()):self.assertIn(len(value)-1,[3,4,6,8],value)
