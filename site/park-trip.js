// Destinations come only from fresh, validated POTA observations.
export function parkDestinations(latest, now=Date.now()) {
 const source=latest?.sources?.pota;
 const fetched=Date.parse(source?.last_success);
 if(source?.status!=='ok'||!Number.isFinite(fetched)||now-fetched>120000||fetched>now+5000)return [];
 const parks=new Map();
 for(const spot of latest.spots||[]){
  const age=now-Date.parse(spot.spotTime);
  if(!spot.reference||!Number.isFinite(age)||age>3600000||age< -300000)continue;
  let park=parks.get(spot.reference);
  if(!park){park={id:spot.reference,name:spot.name||spot.reference,spots:[],bands:[],lastSpotted:spot.spotTime};parks.set(park.id,park);}
  park.spots.push({...spot});
  if(!park.bands.includes(spot.band))park.bands.push(spot.band);
  if(Date.parse(spot.spotTime)>Date.parse(park.lastSpotted))park.lastSpotted=spot.spotTime;
 }
 return [...parks.values()].sort((a,b)=>Date.parse(b.lastSpotted)-Date.parse(a.lastSpotted)||a.id.localeCompare(b.id)).slice(0,24);
}
export function destinationTheme(reference){
 // Artistic scene variants, not claims about a park's terrain.
 return ['meadow','waterside','lookout'][[...reference].reduce((sum,c)=>sum+c.charCodeAt(0),0)%3];
}
if(typeof document!=='undefined'){
 const $=id=>document.getElementById(id);
 const dialog=$('trip-dialog');
 let parks=[],selected=null,sourceFresh=false,visited=new Set(),returnFocus=null;
 const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 function update(latest){
  const next=parkDestinations(latest);sourceFresh=latest?.sources?.pota?.status==='ok'&&Date.now()-Date.parse(latest.sources.pota.last_success)<=120000;
  parks=next;
  if(selected){const revised=parks.find(p=>p.id===selected.id);if(revised)selected=revised;}
  else if(parks.length)selected=parks[0];
  $('trip-launch-note').textContent=parks.length?`${parks.length} parks on the dial`:'Waiting for POTA';
  if(dialog.open)render();
 }
 function render(){
  const current=selected&&parks.find(p=>p.id===selected.id);
  const active=Boolean(current&&sourceFresh);
  $('trip-scene').dataset.terrain=destinationTheme(selected?.id||'');
  $('trip-scene').dataset.broadcast=active?'on':'off';
  $('trip-title').textContent=selected?.name||'The radio is packed.';
  $('trip-reference').textContent=selected?.id||'WAITING FOR A FRESH FEED';
  $('trip-live').textContent=active?`${selected.spots.length} spot${selected.spots.length===1?'':'s'} · ${selected.bands.join(' / ')}`:selected?'No longer in the current feed':'New park spots will appear here.';
  $('trip-update').textContent=active?'POTA spots from the past hour. Refreshes every minute.':selected?'This stop stays open. Its last details are saved here until you leave.':'Use Refresh to check POTA again. No stops are invented.';
  $('trip-map').disabled=!active;
  const list=$('trip-calls');list.replaceChildren();
  if(selected){
   const unique=[...new Map(selected.spots.map(s=>[`${s.activator}:${s.band}:${s.mode}`,s])).values()];
   for(const s of unique.slice(0,8)){
    const row=node('div',undefined,'trip-signal');
    const details=node('span');details.append(node('strong',s.activator),node('small',`${s.band} · ${s.mode} · ${(Number(s.frequency)/1000).toFixed(3)} MHz`));
    const pin=node('button','Save contact');pin.disabled=!active;pin.onclick=()=>{dialog.close();window.pinSignalSpot?.(s);};row.append(details,pin);list.append(row);
   }
   const location=selected.spots.find(s=>Number.isFinite(s.latitude)&&Number.isFinite(s.longitude));
   $('trip-coordinates').textContent=location?`${location.latitude.toFixed(3)}°, ${location.longitude.toFixed(3)}°`:'No coordinates reported';
  }else $('trip-coordinates').textContent='';
  const index=parks.findIndex(p=>p.id===selected?.id);
  $('trip-position').textContent=parks.length?`${index<0?'Last stop':index+1} / ${parks.length} · ${visited.size} visited`:'0 stops';
  $('trip-prev').disabled=parks.length<2;$('trip-next').disabled=!parks.length||(parks.length===1&&index===0);
  $('trip-band-flags').replaceChildren(...(active?selected.bands:[]).map(b=>{const n=node('button',b);n.setAttribute('aria-label',`Show ${b} signals at ${selected.name}`);n.onclick=()=>openMap(b);return n;}));
 }
 function travel(delta){if(!parks.length)return;const index=parks.findIndex(p=>p.id===selected?.id);selected=parks[(index+delta+parks.length)%parks.length];visited.add(selected.id);dialog.classList.remove('arriving');void dialog.offsetWidth;dialog.classList.add('arriving');render();}
 function openMap(band=''){if(!selected)return;dialog.close();window.openParkOnMap?.(selected.id,band);}
 $('trip-launch').onclick=()=>{returnFocus=document.activeElement;dialog.showModal();if(selected)visited.add(selected.id);render();};
 $('trip-close').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{if(!document.querySelector('dialog[open]'))returnFocus?.focus();});
 $('trip-prev').onclick=()=>travel(-1);$('trip-next').onclick=()=>travel(1);$('trip-map').onclick=()=>openMap();
 $('trip-radio').onclick=()=>{$('trip-details').open=!$('trip-details').open;};
 dialog.addEventListener('keydown',e=>{if(e.target.closest('input,select,textarea')||!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();e.stopPropagation();travel(e.key==='ArrowRight'?1:-1);});
 window.updateParkTrip=update;
}
