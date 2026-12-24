import test from 'node:test';import assert from 'node:assert/strict';
import {harness,fixture} from './support/app-harness.mjs';
const rows=h=>h.element('activation-list').children;
test('isolated historical samples remain visible and missing windows stay gaps',async()=>{
 const datasets=fixture();datasets.history.spots[0].spotTime=datasets.history.windows[0].time;
 const h=await harness({datasets}),series=h.charts[0].data.datasets[0];
 assert.equal(series.data.filter(n=>n!==null).length,1);
 assert.ok(series.data.some(n=>n>0));
 assert.ok(series.data.some(n=>n===null));
 assert.ok(series.pointRadius>0,'an isolated sample needs a visible marker');
 assert.match(h.element('chart-coverage').textContent,/1 of 96 half-hour windows recorded/);
});
test('Activity series use explicit toggles, retain selection on refresh, and support keyboard navigation',async()=>{
 const h=await harness({datasets:fixture()}),group=h.element('chart-series');
 const find=label=>group.children.find(b=>b.getAttribute('aria-label')===label);
 assert.equal(h.charts[0].options.plugins.legend.display,false);
 assert.equal(find('Total').getAttribute('aria-pressed'),'true');
 assert.equal(find('20m').getAttribute('aria-pressed'),'false');
 await find('20m').click();
 assert.equal(find('20m').getAttribute('aria-pressed'),'true');
 assert.equal(h.charts[0].data.datasets.find(d=>d.label==='20m').hidden,false);
 assert.equal(h.element('filter-band').value,'');
 await h.reload();assert.equal(find('20m').getAttribute('aria-pressed'),'true');
 await find('Total').event('keydown',{key:'End'});
 assert.equal(group.children.at(-1).getAttribute('tabindex'),'0');
 await group.children.at(-1).event('keydown',{key:'Home'});
 assert.equal(find('Total').getAttribute('tabindex'),'0');
 await find('20m').click();
 assert.equal(h.charts[0].data.datasets.find(d=>d.label==='20m').hidden,true);
});
async function change(h,id,value){h.element(id).value=String(value);await h.element(id).event('change');}
test('startup loads same-origin observations and matches map/list counts',async()=>{const h=await harness({datasets:fixture()});assert.equal(rows(h).length,3);assert.equal(h.element('metric-spots').textContent,'3');assert.match(h.element('map-count').textContent,/2 mapped · 1 without coordinates/);assert.equal(h.L.groups[0].layers.length,2);assert.equal(h.charts.length,1);assert.match(h.element('live-status').textContent,/FRESH/);assert.equal(h.requests.length,3);});
test('band, mode, search, distance and reset handlers stay synchronized',async()=>{const h=await harness({datasets:fixture()});await change(h,'filter-band','40m');assert.equal(rows(h).length,1);assert.match(rows(h)[0].textContent,/TEST2/);await change(h,'filter-mode','CW');assert.equal(rows(h).length,0);await h.element('reset').click();await change(h,'max-distance',500);assert.equal(rows(h).length,1);assert.match(rows(h)[0].textContent,/TEST1/);await h.element('reset').click();h.element('search').value='Fixture park 2';await h.element('search').event('input');await h.flush();assert.equal(rows(h).length,1);assert.match(rows(h)[0].textContent,/TEST2/);});
test('historical heatmap selection includes spots older than the live age cutoff',async()=>{const datasets=fixture(),h=await harness({datasets});const old=datasets.history.spots.find(s=>s.spotId==='4'),hour=new Date(old.spotTime).getUTCHours();const grid=h.element('heatmap').children[0],bandIndex=5;await grid.children[25+bandIndex*25+1+hour].click();assert.ok(rows(h).some(row=>row.textContent.includes('TEST4')));assert.equal(h.element('time-selection').hidden,false);await h.element('time-selection').children[1].click();assert.equal(rows(h).length,2);assert.ok(!rows(h).some(row=>row.textContent.includes('TEST4')));});
test('station coordinates, grids, map placement and reload persistence',async()=>{const datasets=fixture(),h=await harness({datasets});await h.element('station-open').click();assert.equal(h.element('station-dialog').open,true);h.element('grid-input').value='IO91wm';await h.element('grid-apply').click();assert.ok(Number(h.element('station-lat').value)>51);h.element('location-name').value='London station';await h.element('station-form').event('submit');assert.equal(h.element('station-name').textContent,'London station');assert.equal(h.element('station-dialog').open,false);assert.ok(JSON.parse(h.storage.get('signalscope.station')).latitude>51);const next=await harness({datasets,storage:h.storage});assert.equal(next.element('station-name').textContent,'London station');await next.element('pick-location').click();next.L.maps[0].events.click({latlng:{lat:10,lng:179}});assert.equal(next.element('station-name').textContent,'Map-selected station');assert.match(next.element('station-coordinates').textContent,/10\.0000/);});
test('station-relative recommendation changes with target and station',async()=>{const h=await harness({datasets:fixture()});await change(h,'target',0);assert.match(h.element('recommend-band').textContent,/20m/);await change(h,'target',4);assert.match(h.element('recommend-band').textContent,/INSUFFICIENT/);});
test('location search is explicit, cached, and device permission errors are recoverable',async()=>{const h=await harness({datasets:fixture(),geolocation:'denied'});await h.element('station-open').click();h.element('location-query').value='London';assert.equal(h.requests.length,3);await h.element('location-search').click();assert.equal(h.requests.length,4);await h.element('location-results').children[0].click();assert.equal(h.element('location-name').value,'London');await h.element('location-search').click();assert.equal(h.requests.length,4);await h.element('geolocate').click();assert.match(h.element('station-error').textContent,/could not be obtained/);});
test('selecting activator highlights it and controls a single bearing line',async()=>{const h=await harness({datasets:fixture()});await rows(h)[0].children[0].children[0].click();assert.equal(h.L.lines.length,1);assert.ok(rows(h)[0].classes.has('selected'));h.element('bearing-line').checked=false;await h.element('bearing-line').event('change');assert.equal(h.L.lines.length,1);});
test('dataset failure keeps last good observations and releases refresh control',async()=>{const fail=[],h=await harness({datasets:fixture(),fail});fail.push('latest');await h.reload();assert.equal(rows(h).length,3);assert.match(h.element('notice').textContent,/refresh failed/);assert.equal(h.element('refresh').disabled,false);});
test('empty startup and missing third-party libraries fail gracefully',async()=>{const data=fixture();data.latest.spots=[];data.latest.sources={};data.history={spots:[],windows:[],coverage:[]};const h=await harness({datasets:data,noLibraries:true});assert.equal(rows(h).length,0);assert.match(h.element('map').textContent,/library unavailable/);assert.equal(h.element('chart-fallback').hidden,false);assert.match(h.element('live-status').textContent,/UNAVAILABLE/);assert.match(h.element('band-cards').textContent,/No data/);});
test('malformed datasets preserve last-good UI instead of crashing the refresh',async()=>{const data=fixture(),h=await harness({datasets:data});data.latest={spots:[null,{activator:'bad'}],sources:{}};data.history={spots:[],windows:[],coverage:null};data.model={status:'ready'};await h.reload();assert.equal(rows(h).length,3);assert.match(h.element('notice').textContent,/latest: No valid spot records/);assert.match(h.element('notice').textContent,/history: Invalid history/);assert.match(h.element('notice').textContent,/model: Invalid model/);assert.equal(h.element('refresh').disabled,false);});
test('ring toggles and no-follow station changes preserve viewport',async()=>{const h=await harness({datasets:fixture()});const map=h.L.maps[0];map.center=[0,0];h.document.rings[2].checked=true;await h.document.rings[2].event('change');assert.deepEqual(map.center,[0,0]);assert.equal(h.L.groups[1].layers.filter(l=>l.options.radius).length,3);h.element('follow').checked=false;await h.element('station-open').click();h.element('station-lat').value='51.5';h.element('station-lon').value='-.1';await h.element('station-form').event('submit');assert.deepEqual(map.center,[0,0]);});
test('seven-day heatmap availability follows original collection start',async()=>{const h=await harness({datasets:fixture()});assert.equal(h.element('heat-range').options[2].disabled,false);await change(h,'heat-range',168);assert.equal(h.element('heat-range').value,'168');});
test('fresh model inference is shown only inside its trained station scope',async()=>{const data=fixture();const bands=['160m','80m','60m','40m','30m','20m','17m','15m','12m','10m','6m','2m'];const features=[...bands.map(b=>'band_'+b),...Array.from({length:5},(_,i)=>'bucket_'+i),'hour_sin','hour_cos','flux','kp'];data.model={status:'ready',feature_order:features,coefficients:features.map(()=>0),intercept:0,trained_at:new Date().toISOString(),reference_station:{latitude:42.7298,longitude:-73.6789},test_samples:100,metrics:{accuracy:.5,brier_score:.25,precision:.5,recall:.5},baseline_metrics:{accuracy:.5,brier_score:.25,precision:.5,recall:.5},caveat:'Fixture model only'};const h=await harness({datasets:data});await change(h,'target',0);assert.match(h.element('model-output').textContent,/50%/);await h.element('station-open').click();h.element('station-lat').value='51.5';h.element('station-lon').value='-.1';await h.element('station-form').event('submit');assert.match(h.element('model-output').textContent,/outside its validated geographic scope/);assert.ok(!h.element('model-output').textContent.includes('50%'));});
test('geolocation success can be saved as station, without automatic location calls',async()=>{const h=await harness({datasets:fixture()});assert.equal(h.element('station-name').textContent,'Troy, New York');await h.element('station-open').click();await h.element('geolocate').click();await h.element('station-form').event('submit');assert.equal(h.element('station-name').textContent,'Device location');assert.match(h.element('station-coordinates').textContent,/51\.5000/);});
test('collector output feeds the UI and survives a subsequent upstream outage',async()=>{const {spawnSync}=await import('node:child_process');const script=`
import json,tempfile
from pathlib import Path
from datetime import datetime,timezone,timedelta
from collector.collect import collect,iso,read_json
from model.train import train
now=datetime.now(timezone.utc)
def feed(source):
    if source=='pota': return [{'spotId':8001,'activator':'PIPELINE','frequency':'14074','spotTime':iso(now-timedelta(minutes=2)),'latitude':42.8,'longitude':-73.7,'name':'Pipeline fixture','reference':'US-8001','mode':'FT8','comments':'RBN -12 dB','source':'RBN'}]
    return [{'time_tag':iso(now),'flux':150,'kp_index':2}]
with tempfile.TemporaryDirectory() as directory:
    root=Path(directory)
    collect(root,now,feed);train(root)
    first={name:read_json(root/('site/data/'+name+'.json'),{}) for name in ['latest','history','model']}
    def offline(source): raise RuntimeError('test outage')
    collect(root,now+timedelta(minutes=1),offline)
    second={name:read_json(root/('site/data/'+name+'.json'),{}) for name in ['latest','history','model']}
    print(json.dumps({'first':first,'second':second}))
`;const result=spawnSync('python3',['-c',script],{cwd:new URL('..',import.meta.url),encoding:'utf8'});assert.equal(result.status,0,result.stderr);const {first,second}=JSON.parse(result.stdout);const h=await harness({datasets:first});assert.equal(rows(h).length,1);assert.match(rows(h)[0].textContent,/PIPELINE/);assert.equal(h.L.groups[0].layers.length,1);assert.match(h.element('recommend-band').textContent,/20m/);Object.assign(first,second);await h.reload();assert.equal(rows(h).length,1);assert.match(h.element('live-status').textContent,/STALE/);assert.match(h.element('notice').textContent,/last successful observations/);});
test('sort options, band-card selection, stale sources, and hostile labels remain safe',async()=>{const data=fixture();data.latest.spots[0].name='<img src=x onerror=alert(1)>';const h=await harness({datasets:data});await change(h,'sort','closest');assert.match(rows(h)[0].textContent,/TEST1/);await change(h,'sort','farthest');assert.match(rows(h)[0].textContent,/TEST2/);await h.element('band-cards').children[5].click();assert.equal(rows(h).length,2);assert.equal(h.element('filter-band').value,'20m');const label=rows(h).find(r=>r.textContent.includes('TEST1')).children[0].children[1];assert.equal(label.children.length,0);assert.match(label.textContent,/<img/);data.latest.sources.pota.status='error';await h.reload();assert.match(h.element('live-status').textContent,/STALE/);});
test('late cluster callbacks cannot reopen removed markers after filtering',async()=>{const h=await harness({datasets:fixture(),deferClusters:true});await h.element('activation-list').children[0].children[0].children[0].click();assert.equal(h.L.callbacks.length,1);await change(h,'filter-band','40m');assert.doesNotThrow(()=>h.L.callbacks.shift()());assert.equal(rows(h).length,1);});
test('numeric distance edits apply immediately without waiting for blur',async()=>{const h=await harness({datasets:fixture()});h.element('min-distance').value='500';await h.element('min-distance').event('input');assert.equal(rows(h).length,1);assert.match(rows(h)[0].textContent,/TEST2/);h.element('target').value='custom';await h.element('target').event('change');h.element('target-min').value='6000';await h.element('target-min').event('input');assert.match(h.element('recommend-band').textContent,/INSUFFICIENT/);});
test('fullscreen falls back to an expandable map when native API is unavailable',async()=>{const h=await harness({datasets:fixture()});await h.element('map-fullscreen').click();assert.equal(h.element('map-fullscreen').textContent,'⤡ Exit expanded map');assert.equal(h.element('map-fullscreen').getAttribute('aria-pressed'),'true');await h.element('map-fullscreen').click();assert.equal(h.element('map-fullscreen').textContent,'⤢ Fullscreen');assert.equal(h.document.body.style.overflow,'');});

test('replay map and list use capture-time age, survive live refresh, and return to live explicitly',async()=>{
 const data=fixture(),h=await harness({datasets:data});
 const capturedAt=new Date(Date.now()-86400000).toISOString();
 const spot={...data.latest.spots[0],activator:'RECORDED',spotTime:new Date(Date.parse(capturedAt)-300000).toISOString()};
 h.context.window.setSignalReplayFrame({capturedAt,spots:[spot]});
 assert.equal(rows(h).length,1);assert.match(rows(h)[0].textContent,/RECORDED/);assert.match(rows(h)[0].textContent,/5m ago/);
 assert.equal(h.L.groups[0].layers.length,1);assert.equal(h.element('replay-active').hidden,false);
 assert.equal(h.element('log-title-text').textContent,'Recorded signals');
 data.latest.spots[0].activator='LATEST';await h.reload();assert.match(rows(h)[0].textContent,/RECORDED/);
 await h.context.window.openParkOnMap(data.latest.spots[0].reference);assert.equal(h.context.window.signalReplayFrame,null);
 assert.equal(h.element('replay-active').hidden,true);assert.equal(h.element('log-title-text').textContent,'Live signals');
 assert.ok(rows(h).some(r=>r.textContent.includes('LATEST')));
});
test('historical heatmap selection exits replay rather than mixing two timelines',async()=>{
 const data=fixture(),h=await harness({datasets:data});
 h.context.window.setSignalReplayFrame({capturedAt:new Date().toISOString(),spots:[data.latest.spots[0]]});
 const old=data.history.spots.find(s=>s.spotId==='4'),hour=new Date(old.spotTime).getUTCHours();
 await h.element('heatmap').children[0].children[25+5*25+1+hour].click();
 assert.equal(h.context.window.signalReplayFrame,null);assert.ok(rows(h).some(r=>r.textContent.includes('TEST4')));
});

test('active filter chips clear one constraint and preserve the other filters',async()=>{
 const h=await harness({datasets:fixture()});
 h.element('filter-band').value='20m';await h.element('filter-band').event('change');
 h.element('filter-mode').value='FT8';await h.element('filter-mode').event('change');
 const chips=h.element('active-filter-list').children;
 assert.ok(chips.some(b=>b.textContent.includes('Band: 20m')));
 await chips.find(b=>b.textContent.includes('Band: 20m')).click();
 assert.equal(h.element('filter-band').value,'');assert.equal(h.element('filter-mode').value,'FT8');
 assert.equal(h.element('reset').disabled,false);
 await h.element('reset').click();assert.equal(h.element('filter-mode').value,'');assert.equal(h.element('active-filter-list').hidden,true);assert.equal(h.element('reset').disabled,true);
});

test('mobile Map and List controls preserve the active filtered dataset',async()=>{
 const h=await harness({datasets:fixture()});
 h.element('filter-band').value='20m';await h.element('filter-band').event('change');
 const count=rows(h).length;
 await h.element('signal-view-map').click();assert.equal(h.context.document.body.dataset.signalLayout,'map');assert.equal(h.element('signal-view-map').getAttribute('aria-pressed'),'true');
 await h.element('signal-view-list').click();assert.equal(h.context.document.body.dataset.signalLayout,'list');assert.equal(rows(h).length,count);assert.equal(h.element('filter-band').value,'20m');
});

test('returning to a tab resets its scroll only after it is visible',async()=>{
 const h=await harness({datasets:fixture()});
 await h.element('nav-about').click();h.element('tab-about').scrollTop=900;
 await h.element('nav-log').click();assert.equal(h.element('tab-about').hidden,true);
 await h.element('nav-about').click();assert.equal(h.element('tab-about').hidden,false);assert.equal(h.element('tab-about').scrollTop,0);
});
