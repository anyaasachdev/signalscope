import test from 'node:test';
import assert from 'node:assert/strict';
import {aboutSectionKey} from '../site/about-sections.js';
import {neighborhoodDirection} from '../site/neighborhood.js';
test('About section keyboard navigation wraps and supports Home and End',()=>{
 assert.equal(aboutSectionKey('overview','ArrowLeft'),'data');
 assert.equal(aboutSectionKey('data','ArrowRight'),'overview');
 assert.equal(aboutSectionKey('features','ArrowRight'),'engineering');
 assert.equal(aboutSectionKey('data','Home'),'overview');
 assert.equal(aboutSectionKey('overview','End'),'data');
 assert.equal(aboutSectionKey('overview','Enter'),null);
});
test('camera travel follows the shortest route and reverses with navigation',()=>{
 assert.equal(neighborhoodDirection('log','pinboard'),1);
 assert.equal(neighborhoodDirection('pinboard','log'),-1);
 assert.equal(neighborhoodDirection('about','home'),1);
 assert.equal(neighborhoodDirection('home','about'),-1);
 assert.equal(neighborhoodDirection('home','home'),0);
 assert.equal(neighborhoodDirection(null,'log'),0);
});
