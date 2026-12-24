import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSpots,solarReading,fetchRadioSnapshot} from '../site/live-feed.js';
import {fixture,harness} from './support/app-harness.mjs';
const now=Date.parse('2026-11-29T19:00:00Z');
const raw={spotId:1,activator:'W1AW',frequency:'14061',mode:'CW',reference:'US-0001',name:'Real test record',spotTime:'2026-11-29T18:59:00',latitude:42,longitude:-73,comments:'RBN 12 dB'};
test('POTA zone-less timestamps are UTC regardless of the viewer timezone',()=>{
 const before=process.env.TZ;process.env.TZ='America/New_York';try{const rows=normalizeSpots([raw],now);assert.equal(rows[0].spotTime,'2026-11-29T18:59:00.000Z');assert.equal(rows[0].band,'20m');assert.equal(rows[0].snr_db,12);}finally{if(before===undefined)delete process.env.TZ;else process.env.TZ=before;}
});
test('live normalization rejects invalid and future rows, preserves missing geography, and deduplicates',()=>{
 const rows=normalizeSpots([raw,raw,{...raw,spotId:2,latitude:null},null,{...raw,invalid:true},{...raw,spotTime:'2099-01-01T00:00:00Z'}],now);
 assert.equal(rows.length,2);assert.equal(rows[1].latitude,null);assert.equal(rows[1].longitude,null);assert.throws(()=>normalizeSpots([{}],now));assert.deepEqual(normalizeSpots([],now),[]);
});
test('NOAA picks the newest valid observation and rejects stale or impossible values',()=>{
 assert.equal(solarReading([{time_tag:'2026-11-29T18:00:00',kp_index:'3'},{time_tag:'2026-11-29T18:30:00',kp_index:'10'}],'kp_index',now).value,3);
 assert.throws(()=>solarReading([{time_tag:'2026-11-27T18:00:00',kp_index:2}],'kp_index',now));
});
test('live refresh updates sources independently and preserves last good POTA data on an upstream failure',async()=>{
 const previous=fixture().latest;
 const fetcher=async url=>({ok:true,json:async()=>url.includes('pota')?[raw]:url.includes('f107')?[{time_tag:'2026-11-29T18:00:00Z',flux:140}]:[{time_tag:'2026-11-29T18:59:00Z',kp_index:2}]});
 const fresh=await fetchRadioSnapshot(previous,{fetcher,now});assert.equal(fresh.latest.spots[0].activator,'W1AW');assert.equal(fresh.errors.length,0);assert.equal(fresh.latest.solar_flux,140);
 const failed=await fetchRadioSnapshot(fresh.latest,{now:now+60000,fetcher:async url=>{if(url.includes('pota'))throw Error('offline');return fetcher(url);}});
 assert.equal(failed.latest.spots[0].activator,'W1AW');assert.equal(failed.latest.sources.pota.last_success,fresh.latest.sources.pota.last_success);assert.equal(failed.latest.sources.pota.status,'error');assert.equal(failed.latest.sources.kp.status,'ok');assert.match(failed.errors.join(),/showing saved/);
});
test('arrows and tabs show exactly one page without a continuous document',async()=>{
 const h=await harness({datasets:fixture()});assert.equal(h.element('main').dataset.view,'log');assert.equal(h.element('map-panel').hidden,false);
 await h.element('view-next').click();assert.equal(h.element('main').dataset.view,'pinboard');assert.equal(h.element('tab-log').hidden,true);assert.equal(h.element('map-panel').hidden,true);
 await h.element('nav-guide').click();assert.equal(h.element('main').dataset.view,'guide');
 await h.element('view-next').click();assert.equal(h.element('main').dataset.view,'about');
 await h.element('view-next').click();assert.equal(h.element('main').dataset.view,'log');
 assert.equal(['log','bands','activity','guide','pinboard','about'].filter(id=>!h.element('tab-'+id).hidden).length,1);
});
test('device location applies immediately and a cancelled request cannot overwrite a station',async()=>{
 const h=await harness({datasets:fixture()});await h.element('station-open').click();await h.element('geolocate').click();assert.equal(h.element('station-name').textContent,'Device location');assert.equal(h.element('grid-input').value,'IO91wm');assert.equal(h.element('geolocate').disabled,false);
 let deliver;h.context.navigator.geolocation.getCurrentPosition=fn=>{deliver=fn;};await h.element('geolocate').click();await h.element('station-cancel').click();deliver({coords:{latitude:0,longitude:0}});assert.match(h.element('station-coordinates').textContent,/51\.5000/);assert.equal(h.element('geolocate').disabled,false);
});

test('about actions and index buttons open their corresponding views',async()=>{
 const h=await harness({datasets:fixture()});
 await h.element('nav-about').click();await h.element('about-live').click();assert.equal(h.element('main').dataset.view,'log');
 await h.element('workspace-index').click();assert.equal(h.element('index-dialog').open,true);await h.element('index-about').click();assert.equal(h.element('main').dataset.view,'about');await h.element('workspace-index').click();await h.element('index-log').click();assert.equal(h.element('main').dataset.view,'log');assert.equal(h.element('index-dialog').open,false);
});
