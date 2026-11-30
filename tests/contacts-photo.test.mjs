import test from 'node:test';
import assert from 'node:assert/strict';
import {nearbyCities} from '../site/city-photo.js';
import {readContacts,writeContacts} from '../site/contact-board.js';
import {harness,fixture} from './support/app-harness.mjs';
test('nearby photo selection prefers the closest settlement over landmarks and maps',()=>{
 const page=(id,lat,description,file='City.jpg')=>({pageid:id,title:String(id),coordinates:[{lat,lon:0}],terms:{description:[description]},thumbnail:{source:'https://upload.wikimedia.org/photo.jpg'},pageimage:file});
 const pages={a:page(1,.01,'historic bridge'),b:page(2,.1,'city in England'),c:page(3,.05,'town in England'),d:page(4,.02,'city in England','City map.png')};
 assert.deepEqual(nearbyCities(pages,{latitude:0,longitude:0}).map(p=>p.pageid),[3,2]);
});
test('invalid stored contacts cannot break the board and write failures are surfaced',()=>{
 assert.deepEqual(readContacts({getItem:()=>'{broken'}),[]);
 assert.deepEqual(readContacts({getItem:()=>JSON.stringify([null,{callsign:'fake'},{}])}),[]);
 assert.throws(()=>writeContacts({setItem(){throw Error('quota');}},[]),/quota/);
});
test('pinning an observed spot does not claim a contact was made; cards can be edited, restored, and reloaded',async()=>{
 const datasets=fixture(),h=await harness({datasets});
 await h.element('activation-list').children[0].children[0].children[2].click();
 assert.equal(h.element('contact-dialog').open,true);
 assert.equal(h.element('contact-call').value,'TEST1');
 assert.equal(h.element('contact-status').value,'wanted');
 h.element('contact-notes').value='<img src=x onerror=alert(1)> a real note';
 await h.element('contact-form').event('submit');
 assert.match(h.element('contact-count').textContent,/1 card.*0 contacts made/);
 let card=h.element('contact-board').children[0];
 assert.equal(card.children.find(n=>n.className==='card-notes').children.length,0);
 await card.children.at(-1).children[0].click();
 h.element('contact-status').value='worked';h.element('contact-time').value='2026-11-29T17:00';
 await h.element('contact-form').event('submit');
 assert.match(h.element('contact-count').textContent,/1 contacts made/);
 const reload=await harness({datasets,storage:h.storage});
 assert.match(reload.element('contact-board').textContent,/TEST1/);
 card=reload.element('contact-board').children[0];await card.children.at(-1).children[1].click();
 assert.match(reload.element('contact-count').textContent,/0 cards/);
 await reload.element('contact-message').children[1].click();
 assert.match(reload.element('contact-count').textContent,/1 card/);
});
test('a failed card save keeps the dialog open and preserves existing contacts',async()=>{
 const storage=new Map(),h=await harness({datasets:fixture(),storage});
 await h.element('contact-add').click();h.element('contact-call').value='W1AW';
 storage.set=()=>{throw Error('quota');};await h.element('contact-form').event('submit');
 assert.equal(h.element('contact-dialog').open,true);
 assert.match(h.element('contact-error').textContent,/could not save/);
 assert.match(h.element('contact-count').textContent,/0 cards/);
});
