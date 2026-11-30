import test from 'node:test';
import assert from 'node:assert/strict';
import {parkDestinations,destinationTheme} from '../site/park-trip.js';
const now=Date.parse('2026-11-30T00:00:00Z');
const spot=(id,band='20m')=>({spotId:id,reference:'US-0001',name:'Park',activator:'TEST',band,spotTime:'2026-11-29T23:55:00Z'});
const latest=spots=>({sources:{pota:{status:'ok',last_success:'2026-11-30T00:00:00Z'}},spots});
test('park stops group real references and bands without mutating the source',()=>{const input=latest([spot('a'),spot('b','40m'),{...spot('c'),reference:'US-0002'}]);const parks=parkDestinations(input,now);assert.equal(parks.length,2);assert.deepEqual(parks[0].bands,['20m','40m']);parks[0].spots[0].name='Changed';assert.equal(input.spots[0].name,'Park');});
test('stale failed or future feeds do not produce active destinations',()=>{for(const patch of [{status:'error'},{last_success:'2026-11-29T23:50:00Z'},{last_success:'2026-11-30T01:00:00Z'}]){const input=latest([spot('a')]);Object.assign(input.sources.pota,patch);assert.deepEqual(parkDestinations(input,now),[]);}});
test('old spots and missing references are excluded; scene variants are stable illustrations',()=>{assert.equal(parkDestinations(latest([{...spot('a'),spotTime:'2026-11-29T20:00:00Z'},{...spot('b'),reference:''}]),now).length,0);assert.equal(destinationTheme('US-0001'),destinationTheme('US-0001'));assert.ok(['meadow','waterside','lookout'].includes(destinationTheme('US-0001')));});
