import {parseLatest} from './core.js';
export const REPLAY_LIMIT=120;
export const MAX_PLAYBACK_GAP=150000;
const minuteKey=value=>new Date(Math.floor(Date.parse(value)/60000)*60000).toISOString();

// Only successful, recent fetches become new recordings. An outage must never
// relabel an old collector payload as a new snapshot.
export function makeReplayFrame(latest,now=Date.now()){
 const source=latest?.sources?.pota,stamp=Date.parse(source?.last_success);
 if(source?.status!=='ok'||!Number.isFinite(stamp)||stamp>now+5000||now-stamp>120000)return null;
 const clean=parseLatest(latest),capturedAt=new Date(stamp).toISOString();
 return restoreReplayFrame({version:1,id:minuteKey(capturedAt),capturedAt,spots:structuredClone(clean.spots),source:{status:'ok',last_success:capturedAt,observed_at:source.observed_at||capturedAt},solar_flux:clean.solar_flux,kp:clean.kp});
}
export function restoreReplayFrame(value){
 try{
  if(value?.version!==1||value.source?.status!=='ok'||value.source?.last_success!==value.capturedAt||typeof value.capturedAt!=='string'||!Number.isFinite(Date.parse(value.capturedAt))||value.id!==minuteKey(value.capturedAt)||!Array.isArray(value.spots))return null;
  const clean=parseLatest({spots:value.spots,sources:{pota:value.source},solar_flux:value.solar_flux,kp:value.kp});
  if(clean.spots.length!==value.spots.length||clean.spots.some(s=>Date.parse(s.spotTime)>Date.parse(value.capturedAt)+300000))return null;
  return structuredClone({...value,spots:clean.spots});
 }catch{return null;}
}
export function mergeReplayFrames(previous,incoming=null,limit=REPLAY_LIMIT){
 const entries=new Map();
 for(const candidate of [...previous,...(incoming?[incoming]:[])]){
  const frame=restoreReplayFrame(candidate);if(!frame)continue;
  const existing=entries.get(frame.id);
  if(!existing||Date.parse(frame.capturedAt)>=Date.parse(existing.capturedAt))entries.set(frame.id,frame);
 }
 const count=Number.isInteger(limit)&&limit>0?Math.min(limit,REPLAY_LIMIT):REPLAY_LIMIT;
 return [...entries.values()].sort((a,b)=>Date.parse(a.capturedAt)-Date.parse(b.capturedAt)).slice(-count);
}
// The displayed frame is immutable even if a newer fetch replaces the same
// minute in storage. Timeline labels must use the same frozen frame as the map.
export function replayDisplayFrame(frames,id,frozen=null){
 if(!id)return null;
 return frozen?.id===id?frozen:frames.find(frame=>frame.id===id)||null;
}
export function nextReplayStep(frames,index,{allowGap=false,maxGap=MAX_PLAYBACK_GAP}={}){
 if(!frames.length)return {index:-1,done:true,blocked:false,gapMs:0};
 if(index>=frames.length-1)return {index:frames.length-1,done:true,blocked:false,gapMs:0};
 const next=Math.max(0,index+1),gapMs=index<0?0:Date.parse(frames[next].capturedAt)-Date.parse(frames[index].capturedAt);
 return {index:next,done:false,blocked:!allowGap&&gapMs>maxGap,gapMs};
}

export function openReplayDatabase(factory=globalThis.indexedDB){
 return new Promise((resolve,reject)=>{
  if(!factory){reject(Error('Browser storage unavailable'));return;}
  let settled=false;const request=factory.open('signalscope.replay.v1',1);
  const timer=setTimeout(()=>{settled=true;reject(Error('Browser storage is blocked'));},8000);
  request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains('snapshots'))db.createObjectStore('snapshots',{keyPath:'id'});};
  request.onerror=()=>{clearTimeout(timer);if(!settled){settled=true;reject(request.error||Error('Could not open recordings'));}};
  request.onsuccess=()=>{clearTimeout(timer);const db=request.result;if(settled){db.close();return;}settled=true;db.onversionchange=()=>db.close();resolve(db);};
 });
}
export function readReplayFrames(db){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('snapshots','readonly'),request=tx.objectStore('snapshots').getAll();let frames=[];
  request.onsuccess=()=>{frames=mergeReplayFrames(request.result);};
  tx.oncomplete=()=>resolve(frames);tx.onabort=tx.onerror=()=>reject(tx.error||Error('Could not read recordings'));
 });
}
// Read, insert and evict in the same read/write transaction. Concurrent tabs
// cannot overwrite each other's retention decisions using an old read result.
export function saveReplayFrame(db,frame,limit=REPLAY_LIMIT){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('snapshots','readwrite'),store=tx.objectStore('snapshots'),request=store.getAll();let frames=[];
  request.onsuccess=()=>{
   try{
    frames=mergeReplayFrames(request.result,frame,limit);const keep=new Set(frames.map(f=>f.id));
    for(const old of request.result)if(!keep.has(old.id))store.delete(old.id);
    const selected=frames.find(f=>f.id===frame.id);if(selected)store.put(selected);
   }catch{tx.abort();}
  };
  tx.oncomplete=()=>resolve(frames);tx.onabort=tx.onerror=()=>reject(tx.error||Error('Could not save recording'));
 });
}
