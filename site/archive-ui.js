// The static app remains usable without the optional local archive service.
const $=id=>document.getElementById(id);
const isLocalDev=location.port==='8000'&&['localhost','127.0.0.1'].includes(location.hostname);
if(!isLocalDev)$('archive-tools').hidden=true;
const apiBase=isLocalDev?`http://${location.hostname}:8001`:'';
let cursor=null,filters={},busy=false;
function cell(text){const td=document.createElement('td');td.textContent=text;return td;}
async function query(append=false){
 if(busy)return;busy=true;$('archive-query').disabled=true;$('archive-more').disabled=true;
 if(!append){cursor=null;filters={band:$('archive-band').value,park:$('archive-park').value.trim(),limit:'25'};}
 const params=new URLSearchParams(Object.entries({...filters,...(cursor?{cursor}:{})}).filter(([,v])=>v));
 try{
  const response=await fetch(apiBase+'/api/history?'+params,{cache:'no-store'});
  if(!response.ok||!response.headers.get('content-type')?.includes('application/json'))throw Error('Archive service unavailable');
  const payload=await response.json();if(!Array.isArray(payload.spots))throw Error('Invalid archive response');
  if(!append)$('archive-rows').replaceChildren();
  for(const spot of payload.spots){const tr=document.createElement('tr');tr.append(cell(spot.spotTime.replace('T',' ').replace('Z',' UTC')),cell(spot.activator),cell(spot.reference),cell(`${spot.band} / ${spot.mode}`));$('archive-rows').append(tr);}
  cursor=payload.next_cursor;$('archive-status').textContent=payload.spots.length?`${$('archive-rows').children.length} archived spots shown. These are past observations, not current activations.`:'No archived spots match.';
 }catch{$('archive-status').textContent='Start the archive server with npm run dev to query history here. The live map is still available.';cursor=null;}
 finally{busy=false;$('archive-query').disabled=false;$('archive-more').disabled=!cursor;}
}
async function monitor(){
 try{
  const responses=await Promise.all([fetch(apiBase+'/api/health',{cache:'no-store'}),fetch(apiBase+'/api/metrics',{cache:'no-store'})]);
  if(responses.some(r=>!r.ok||!r.headers.get('content-type')?.includes('application/json')))throw Error();
  const [health,metrics]=await Promise.all(responses.map(r=>r.json()));
  const lines=Object.entries(health.sources).map(([name,s])=>`${name}: ${s.fresh?'fresh':s.status==='error'?'fetch failed':'delayed'} · ${s.recorded_attempts} monitored attempts${s.recorded_attempts?` · ${s.successful_attempts} succeeded`:''}${s.last_attempt_ms!==null?` · last ${s.last_attempt_ms} ms`:''}`);
  $('archive-health').textContent=lines.join('\n');
  $('archive-metrics').textContent=`${metrics.archive_rows.toLocaleString()} indexed spots · ${metrics.http_requests_measured} API requests measured · handler p95 ${metrics.http_p95_ms===null?'awaiting samples':metrics.http_p95_ms+' ms'}. Local process, network time excluded.`;
 }catch{$('archive-health').textContent='Start the archive server with npm run dev for collector monitoring. Live browser source status is shown above.';}
}
$('archive-query').onclick=()=>query();$('archive-more').onclick=()=>query(true);
$('archive-tools').addEventListener('toggle',()=>{if($('archive-tools').open){monitor();if(!$('archive-rows').children.length)query();}});
setInterval(()=>{if($('archive-tools').open)monitor();},60000);
