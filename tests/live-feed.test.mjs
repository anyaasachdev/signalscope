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
test('home, arrows, and tabs show exactly one page without a continuous document',async()=>{
 const h=await harness({datasets:fixture()});assert.equal(h.element('main').dataset.view,'home');assert.equal(h.element('tab-home').hidden,false);
 await h.element('view-next').click();assert.equal(h.element('main').dataset.view,'log');assert.equal(h.element('tab-home').hidden,true);assert.equal(h.element('map-panel').hidden,false);
 await h.element('view-next').click();assert.equal(h.element('main').dataset.view,'pinboard');assert.equal(h.element('tab-log').hidden,true);assert.equal(h.element('map-panel').hidden,true);
 await h.element('nav-guide').click();assert.equal(h.element('main').dataset.view,'guide');
 await h.element('view-next').click();assert.equal(h.element('main').dataset.view,'about');
 await h.element('view-next').click();assert.equal(h.element('main').dataset.view,'home');
 assert.equal(['home','log','bands','activity','guide','pinboard','about'].filter(id=>!h.element('tab-'+id).hidden).length,1);
});
test('device location applies immediately and a cancelled request cannot overwrite a station',async()=>{
 const h=await harness({datasets:fixture()});await h.element('station-open').click();await h.element('geolocate').click();assert.equal(h.element('station-name').textContent,'Device location');assert.equal(h.element('grid-input').value,'IO91wm');assert.equal(h.element('geolocate').disabled,false);
 let deliver;h.context.navigator.geolocation.getCurrentPosition=fn=>{deliver=fn;};await h.element('geolocate').click();await h.element('station-cancel').click();deliver({coords:{latitude:0,longitude:0}});assert.match(h.element('station-coordinates').textContent,/51\.5000/);assert.equal(h.element('geolocate').disabled,false);
});

test('home actions and index buttons open their corresponding views',async()=>{
 const h=await harness({datasets:fixture()});
 for(const [object,view] of [['home-enter','log'],['home-contacts','pinboard'],['home-guide','guide'],['home-bands','bands'],['home-activity','activity'],['about-live','log']]){await h.element(object).click();assert.equal(h.element('main').dataset.view,view);}
 await h.element('home-recent').click();assert.equal(h.element('main').dataset.view,'log');assert.ok(h.element('activation-list').children.some(row=>row.classes.has('selected')));
 await h.element('workspace-index').click();assert.equal(h.element('index-dialog').open,true);await h.element('index-about').click();assert.equal(h.element('main').dataset.view,'about');await h.element('workspace-index').click();await h.element('index-home').click();assert.equal(h.element('main').dataset.view,'home');assert.equal(h.element('index-dialog').open,false);
});
test('home contact scrap reflects saved contacts without inventing completed contacts',async()=>{
 const h=await harness({datasets:fixture()});assert.equal(h.element('home-contact-call').textContent,'YOUR CALL GOES HERE');
 await h.element('contact-add').click();h.element('contact-call').value='w1aw';h.element('contact-notes').value='Remember this station';await h.element('contact-form').event('submit');assert.equal(h.element('home-contact-call').textContent,'W1AW');assert.equal(h.element('home-contact-summary').textContent,'1 saved / 0 worked');
});
test('rooftop scenes switch discretely and stop at either end',async()=>{
 const h=await harness({datasets:fixture()});
 const visible=()=>['radio','contacts','notes'].filter(id=>!h.element('corner-'+id).hidden);
 assert.deepEqual(visible(),['radio']);assert.equal(h.element('scene-left').disabled,true);
 await h.element('scene-right').click();assert.deepEqual(visible(),['contacts']);
 await h.element('scene-right').click();assert.deepEqual(visible(),['notes']);assert.equal(h.element('scene-right').disabled,true);
 h.context.window.turnRooftopCorner(1);assert.deepEqual(visible(),['notes']);
 await h.element('scene-left').click();assert.deepEqual(visible(),['contacts']);
 await h.element('corner-tab-radio').click();assert.deepEqual(visible(),['radio']);
 assert.equal(h.element('main').dataset.view,'home');
});
test('rooftop tabs support keyboard selection and update accessible state',async()=>{
 const h=await harness({datasets:fixture()});
 await h.element('corner-tab-radio').event('keydown',{key:'End'});
 assert.equal(h.element('corner-tab-notes').getAttribute('aria-selected'),'true');
 assert.equal(h.element('corner-tab-radio').getAttribute('tabindex'),'-1');
 await h.element('corner-tab-notes').event('keydown',{key:'ArrowLeft'});
 assert.equal(h.element('corner-contacts').hidden,false);
 await h.element('corner-tab-contacts').event('keydown',{key:'Home'});
 assert.equal(h.element('corner-radio').hidden,false);
 assert.match(h.element('scene-hint').textContent,/1 of 3: Rooftop/);
});
test('the rooftop tuner opens the chosen band with the live filters applied',async()=>{
 const h=await harness({datasets:fixture()});
 assert.equal(h.element('roof-band-label').textContent,'20m');
 h.element('roof-band').value='3';await h.element('roof-band').event('input');
 assert.equal(h.element('roof-band-label').textContent,'40m');
 assert.equal(h.element('roof-band').getAttribute('aria-valuetext'),'40m');
 await h.element('roof-band-open').click();
 assert.equal(h.element('main').dataset.view,'log');
 assert.equal(h.element('filter-band').value,'40m');
 assert.equal(h.element('activation-list').children.length,1);
 assert.match(h.element('activation-list').textContent,/TEST2/);
});

test('neighbourhood houses open the matching workspace or notebook scene',async()=>{
 const h=await harness({datasets:fixture()});
 await h.element('roof-live').click();assert.equal(h.element('main').dataset.view,'log');
 await h.element('nav-home').click();await h.element('roof-contacts').click();
 assert.equal(h.element('main').dataset.view,'pinboard');
 await h.element('nav-home').click();await h.element('roof-notebook').click();
 assert.equal(h.element('main').dataset.view,'home');
 assert.equal(h.element('corner-notes').hidden,false);
 assert.equal(h.element('corner-tab-notes').getAttribute('aria-selected'),'true');
 assert.equal(h.element('corner-radio').hidden,true);
});

test('home scene changes update the camera key and main home navigation restores the overview',async()=>{
 const h=await harness({datasets:fixture()});
 assert.equal(h.document.body.dataset.corner,'radio');
 await h.element('roof-notebook').click();assert.equal(h.document.body.dataset.corner,'notes');
 await h.element('nav-log').click();await h.element('nav-home').click();
 assert.equal(h.document.body.dataset.corner,'radio');
 assert.equal(h.element('corner-radio').hidden,false);
});
