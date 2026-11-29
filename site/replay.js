import {makeReplayFrame,mergeReplayFrames,nextReplayStep,replayDisplayFrame,openReplayDatabase,readReplayFrames,saveReplayFrame,REPLAY_LIMIT} from './replay-store.js?v=3';
const $=id=>document.getElementById(id);
let frames=[],activeId=null,playing=false,timer=null,db=null,sessionOnly=false,note='Recording successful live fetches while this page is open.';
const label=frame=>frame?frame.capturedAt.slice(0,16).replace('T',' ')+' UTC':'No recordings yet';
const index=()=>frames.findIndex(f=>f.id===activeId);
function pause(){playing=false;clearTimeout(timer);timer=null;}
function update(){
 const i=index(),selected=replayDisplayFrame(frames,activeId,window.signalReplayFrame);
 $('replay-count').textContent=`${frames.length} saved`;
 $('replay-range').max=String(Math.max(0,frames.length-1));$('replay-range').disabled=!frames.length;
 $('replay-range').value=String(i<0?Math.max(0,frames.length-1):i);
 $('replay-range').setAttribute('aria-valuetext',label(selected||frames.at(-1)));
 $('replay-time').textContent=activeId?label(selected):'Live now';
 $('replay-prev').disabled=!frames.length||i===0;$('replay-prev').textContent=i<0?'View latest':'←';$('replay-prev').setAttribute('aria-label',i<0?'View latest recording':'Previous recording');
 $('replay-next').disabled=!frames.length||i<0||i===frames.length-1;
 $('replay-play').disabled=frames.length<2;$('replay-play').textContent=playing?'Pause':'Play';
 $('replay-play').setAttribute('aria-pressed',String(playing));
 $('replay-export').disabled=!frames.length;
 $('replay-note').textContent=note;
 $('replay-storage').textContent=sessionOnly?'Session only: browser storage is unavailable.':`Saved on this device. The newest ${REPLAY_LIMIT} snapshots are kept.`;
}
function select(i){
 const frame=frames[Math.max(0,Math.min(frames.length-1,i))];if(!frame)return;
 activeId=frame.id;window.setSignalReplayFrame?.(frame);update();
}
function live(){pause();activeId=null;note='Recording successful live fetches while this page is open.';window.setSignalReplayFrame?.(null);update();}
function schedule(){
 clearTimeout(timer);timer=setTimeout(()=>{
  if(!playing)return;const next=nextReplayStep(frames,index());
  if(next.done){pause();note='End of the saved recordings. Choose Live to return to the current feed.';update();return;}
  if(next.blocked){pause();note=`Playback paused at a ${Math.round(next.gapMs/60000)} minute recording gap. Use Next or the timeline to continue.`;update();return;}
  select(next.index);schedule();
 },1500/Number($('replay-speed').value||1));
}
$('replay-range').oninput=()=>{pause();note='Recorded feed snapshot. Distances use your current station.';select(Number($('replay-range').value));};
$('replay-prev').onclick=()=>{pause();note='Recorded feed snapshot. Distances use your current station.';select(index()<0?frames.length-1:index()-1);};
$('replay-next').onclick=()=>{pause();note='Moved to the next recorded snapshot; any time gap remains unrecorded.';select(index()+1);};
$('replay-play').onclick=()=>{
 if(playing){pause();update();return;}
 if(frames.length<2)return;
 if(index()<0||index()===frames.length-1)select(0);
 playing=true;note='Playing recorded snapshots. Playback pauses at recording gaps.';update();schedule();
};
$('replay-speed').onchange=()=>{if(playing)schedule();};
$('replay-live').onclick=live;
window.cancelSignalReplay=()=>{pause();activeId=null;update();};
$('replay-export').onclick=()=>{
 const payload={version:1,application:'SignalScope replay',exportedAt:new Date().toISOString(),frames,selectedFrame:activeId?window.signalReplayFrame:null};
 const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download='signalscope-recordings.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
const ready=openReplayDatabase().then(async value=>{db=value;frames=await readReplayFrames(db);update();}).catch(()=>{sessionOnly=true;update();});
let writes=Promise.resolve();
window.recordRadioSnapshot=latest=>{
 let frame;try{frame=makeReplayFrame(latest);}catch{return Promise.resolve();}if(!frame)return Promise.resolve();
 writes=writes.then(()=>ready).then(async()=>{
  if(db){try{frames=await saveReplayFrame(db,frame);}catch{sessionOnly=true;db.close();db=null;frames=mergeReplayFrames(frames,frame);}}
  else frames=mergeReplayFrames(frames,frame);
  if(activeId&&!frames.some(f=>f.id===activeId)){pause();note='The selected recording was retired by retention. Showing the oldest saved snapshot.';select(0);}
  update();
 }).catch(()=>{sessionOnly=true;note='Could not save this recording; live data is unaffected.';update();});
 return writes;
};
update();

const replayPanel=$('replay-controls');
document.addEventListener('click',event=>{if(replayPanel.open&&!replayPanel.contains(event.target))replayPanel.open=false;});
replayPanel.addEventListener('keydown',event=>{if(event.key==='Escape'&&replayPanel.open){replayPanel.open=false;replayPanel.querySelector('summary').focus();event.stopPropagation();}});
