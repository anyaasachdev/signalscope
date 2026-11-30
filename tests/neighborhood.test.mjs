import test from 'node:test';
import assert from 'node:assert/strict';
import {neighborhoodCamera,neighborhoodPlace} from '../site/neighborhood.js';
test('radio tools get distinct, bounded neighbourhood cameras',()=>{
 const views=['home','log','pinboard','bands','activity','guide','about'];
 const cameras=views.map(neighborhoodCamera);
 for(const c of cameras){assert.ok(c.zoom>=1&&c.zoom<=1.6);assert.ok(Math.abs(c.x)<=50);assert.ok(Math.abs(c.y)<=25);assert.ok(c.label.length>0);}
 assert.notDeepEqual(neighborhoodCamera('log'),neighborhoodCamera('pinboard'));
 assert.notDeepEqual(neighborhoodCamera('pinboard'),neighborhoodCamera('bands'));
 assert.deepEqual(neighborhoodCamera('unknown'),neighborhoodCamera('home'));
 const changed=neighborhoodCamera('log');changed.x=900;
 assert.equal(neighborhoodCamera('log').x,10);
});

test('homepage scene tabs also travel to the corresponding house',()=>{
 assert.deepEqual(neighborhoodCamera('home','contacts'),neighborhoodCamera('pinboard'));
 assert.deepEqual(neighborhoodCamera('home','notes'),neighborhoodCamera('bands'));
 assert.deepEqual(neighborhoodCamera('home','radio'),neighborhoodCamera('home'));
 assert.deepEqual(neighborhoodCamera('home','unknown'),neighborhoodCamera('home'));
});

test('every tool visits a distinct atlas area with a named landmark',()=>{
 const views=['log','pinboard','bands','activity','guide','about'];
 const places=views.map(v=>neighborhoodPlace(v));
 assert.equal(new Set(places.map(p=>`${p.x}:${p.y}`)).size,6);
 for(const place of places){assert.ok(place.label.length>3);assert.ok(place.radio>=0&&place.radio<=100);}
 assert.equal(neighborhoodPlace('pinboard').label,'Post office');
 assert.deepEqual(neighborhoodPlace('unknown'),neighborhoodPlace('home'));
});
test('home corner navigation visits matching destinations without mutating route data',()=>{
 assert.deepEqual(neighborhoodPlace('home','contacts'),neighborhoodPlace('pinboard'));
 assert.deepEqual(neighborhoodPlace('home','notes'),neighborhoodPlace('guide'));
 const changed=neighborhoodPlace('guide');changed.x=999;
 assert.equal(neighborhoodPlace('guide').x,50);
});
