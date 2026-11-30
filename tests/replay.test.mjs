import test from 'node:test';
import assert from 'node:assert/strict';
import {makeReplayFrame,restoreReplayFrame,mergeReplayFrames,nextReplayStep,replayDisplayFrame,openReplayDatabase,saveReplayFrame} from '../site/replay-store.js';
const base=Date.parse('2026-11-30T00:00:30Z');
function snapshot(at=base,call='W1TEST'){
 const time=new Date(at).toISOString();
 return {sources:{pota:{status:'ok',last_success:time,observed_at:time}},spots:[{spotId:'one',activator:call,spotTime:new Date(at-300000).toISOString(),frequency:14074,band:'20m',mode:'FT8',latitude:43,longitude:-74,reference:'US-001',source:'POTA',name:'A park'}],solar_flux:150,kp:2};
}
const frame=(n,call)=>makeReplayFrame(snapshot(base+n*60000,call),base+n*60000);
test('recordings use successful fetch time and never relabel stale or failed data',()=>{
 const s=snapshot(),f=makeReplayFrame(s,base);
 assert.equal(f.id,'2026-11-30T00:00:00.000Z');assert.equal(f.capturedAt,'2026-11-30T00:00:30.000Z');
 assert.equal(makeReplayFrame(s,base+180000),null);
 s.sources.pota.status='error';assert.equal(makeReplayFrame(s,base),null);
 assert.equal(makeReplayFrame(snapshot(base+30000),base),null);
 assert.equal(makeReplayFrame({spots:[],sources:{}},base),null);
});
test('stored snapshots are independent of later live feed mutations',()=>{
 const s=snapshot(),f=makeReplayFrame(s,base);s.spots[0].activator='CHANGED';assert.equal(f.spots[0].activator,'W1TEST');
 const restored=restoreReplayFrame(f);restored.spots[0].name='Other';assert.equal(f.spots[0].name,'A park');
});
test('same-minute captures are idempotent and out-of-order writes cannot replace a newer capture',()=>{
 const first=frame(0,'FIRST'),newer=makeReplayFrame(snapshot(base+10000,'NEWER'),base+10000);
 const merged=mergeReplayFrames([newer],first);assert.equal(merged.length,1);assert.equal(merged[0].spots[0].activator,'NEWER');
 assert.equal(mergeReplayFrames([first],newer)[0].spots[0].activator,'NEWER');
});
test('retention keeps chronological newest recordings and does not mutate its inputs',()=>{
 const input=[frame(5),frame(0),frame(2),frame(4)];const merged=mergeReplayFrames(input,frame(3),3);
 assert.deepEqual(merged.map(f=>f.id),[3,4,5].map(n=>frame(n).id));assert.equal(input.length,4);
 assert.equal(mergeReplayFrames(Array.from({length:135},(_,i)=>frame(i)),null,500).length,120);
});
test('corrupt, future and unsupported recordings are rejected; a real empty feed is valid',()=>{
 const f=frame(0);
 for(const bad of [{...f,version:2},{...f,id:'wrong'},{...f,capturedAt:'bad'},{...f,spots:'wrong'},{...f,source:{...f.source,status:'error'}},{...f,spots:[{...f.spots[0],spotTime:new Date(base+600000).toISOString()}]}])assert.equal(restoreReplayFrame(bad),null);
 const empty=snapshot();empty.spots=[];assert.equal(makeReplayFrame(empty,base).spots.length,0);
 assert.equal(mergeReplayFrames([null,{bad:true},f]).length,1);
});
test('automatic playback stops at unrecorded gaps while explicit navigation can cross them',()=>{
 const frames=[frame(0),frame(1),frame(12)];
 assert.equal(nextReplayStep(frames,0).blocked,false);
 assert.equal(nextReplayStep(frames,1).blocked,true);
 assert.equal(nextReplayStep(frames,1).gapMs,11*60000);
 assert.equal(nextReplayStep(frames,1,{allowGap:true}).blocked,false);
 assert.equal(nextReplayStep(frames,2).done,true);assert.equal(nextReplayStep([],0).index,-1);
 assert.equal(nextReplayStep(frames,-1).index,0);
});
test('unavailable IndexedDB reports failure so the UI can use session-only recording',async()=>{
 await assert.rejects(openReplayDatabase(null),/unavailable/);
});

function transactionFixture(initial,{failPut=false}={}){
 let saved=structuredClone(initial);const modes=[];
 return {modes,read:()=>structuredClone(saved),transaction(_name,mode){
  modes.push(mode);let aborted=false;const writes=[];
  const tx={objectStore:()=>store,abort(){aborted=true;tx.error=Error('storage failure');queueMicrotask(()=>tx.onabort?.());}};
  const store={getAll(){const request={};queueMicrotask(()=>{
   request.result=structuredClone(saved);request.onsuccess();
   queueMicrotask(()=>{if(aborted)return;const next=new Map(saved.map(f=>[f.id,f]));for(const [action,value] of writes){if(action==='put')next.set(value.id,value);else next.delete(value);}saved=[...next.values()];tx.oncomplete();});
  });return request;},put(value){if(failPut)throw Error('quota');writes.push(['put',structuredClone(value)]);},delete(id){writes.push(['delete',id]);}};
  return tx;
 }};
}
test('the storage transaction cannot clobber a newer same-minute capture with an older write',async()=>{
 const newer=makeReplayFrame(snapshot(base+10000,'NEWER'),base+10000),db=transactionFixture([newer]);
 await saveReplayFrame(db,frame(0,'OLDER'));assert.equal(db.read()[0].spots[0].activator,'NEWER');
 assert.deepEqual(db.modes,['readwrite']);
});
test('insert and retention commit together, and an aborted write preserves the old archive',async()=>{
 const original=[frame(0),frame(1),frame(2)],db=transactionFixture(original);
 await saveReplayFrame(db,frame(3),3);assert.deepEqual(db.read().map(f=>f.id).sort(),[1,2,3].map(n=>frame(n).id));
 const blocked=transactionFixture(original,{failPut:true});
 await assert.rejects(saveReplayFrame(blocked,frame(3),3),/storage failure/);
 assert.deepEqual(blocked.read().map(f=>f.id),original.map(f=>f.id));
});

test('a replacement capture cannot change the displayed timestamp of a frozen same-minute snapshot',()=>{
 const selected=frame(0,'SELECTED'),newer=makeReplayFrame(snapshot(base+10000,'NEWER'),base+10000);
 const archive=mergeReplayFrames([selected],newer);
 assert.equal(replayDisplayFrame(archive,selected.id,selected).capturedAt,selected.capturedAt);
 assert.equal(replayDisplayFrame(archive,selected.id,selected).spots[0].activator,'SELECTED');
 assert.equal(replayDisplayFrame(archive,newer.id,newer).spots[0].activator,'NEWER');
 assert.equal(replayDisplayFrame(archive,null,selected),null);
});
