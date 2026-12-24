import test from 'node:test';
import assert from 'node:assert/strict';
import {aboutSectionKey} from '../site/about-sections.js';
test('About section keyboard navigation wraps and supports Home and End',()=>{
 assert.equal(aboutSectionKey('overview','ArrowLeft'),'data');
 assert.equal(aboutSectionKey('data','ArrowRight'),'overview');
 assert.equal(aboutSectionKey('features','ArrowRight'),'engineering');
 assert.equal(aboutSectionKey('data','Home'),'overview');
 assert.equal(aboutSectionKey('overview','End'),'data');
 assert.equal(aboutSectionKey('overview','Enter'),null);
});
