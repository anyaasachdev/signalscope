import test from 'node:test';
import assert from 'node:assert/strict';
import {pointerOffset,artworkRect} from '../site/interactions.js';
test('pointer pull stays bounded so interactive objects remain reachable',()=>{
 const rect={left:100,top:100,width:200,height:100};
 assert.deepEqual(pointerOffset(200,150,rect,7),{x:0,y:0});
 assert.deepEqual(pointerOffset(10000,-10000,rect,7),{x:7,y:-7});
 const empty=pointerOffset(0,0,{left:0,top:0,width:0,height:0});
 assert.ok(Number.isFinite(empty.x)&&Number.isFinite(empty.y));
});
test('rooftop links follow the contained artwork in wide and tall frames',()=>{
 assert.deepEqual(artworkRect(1000,500,2000,700),{left:0,top:150,width:1000,height:350});
 assert.deepEqual(artworkRect(1200,350,2000,700),{left:100,top:0,width:1000,height:350});
 assert.deepEqual(artworkRect(0,0,0,0),{left:0,top:0,width:0,height:0});
});

test('house links use the full portrait-like scene on narrow screens',()=>{
 assert.deepEqual(artworkRect(330,300,1536,1024),{left:0,top:80,width:330,height:220});
});

test('cover artwork cropping keeps house hit regions aligned with the full-screen scene',()=>{
 assert.deepEqual(artworkRect(1280,720,1600,1000,'cover'),{left:0,top:-80,width:1280,height:800});
 assert.deepEqual(artworkRect(375,587,1600,1000,'contain'),{left:0,top:352.625,width:375,height:234.375});
});
