import {BANDS,COLORS,BUCKETS,DEFAULT,geo,gridToCoords,coordsToGrid,status,segmentLine,probability,safeStation,destination,parseLatest,parseHistory,parseModel} from './core.js';
const $=id=>document.getElementById(id),txt=(id,v)=>$(id).textContent=v;
const fmt=n=>Number.isFinite(n)?Math.round(n).toLocaleString():'N/A';
const color=b=>COLORS[BANDS.indexOf(b)]||'#a4afbb';
const age=t=>Math.max(0,Math.floor((Date.now()-Date.parse(t))/60000));
const listAge=t=>Math.max(0,Math.floor(((window.signalReplayFrame?Date.parse(window.signalReplayFrame.capturedAt):Date.now())-Date.parse(t))/60000));
const time=t=>t&&Number.isFinite(Date.parse(t))?new Date(t).toLocaleString(undefined,{timeZone:'UTC',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})+' UTC':'Never';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
function stored(key,fallback){try{return JSON.parse(localStorage.getItem(key))||fallback;}catch{return fallback;}}
function save(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{/* Storage may be disabled. */}}
let station=stored('signalscope.station',DEFAULT);if(!safeStation(station))station={...DEFAULT};
let latest={spots:[],sources:{}},history={spots:[],windows:[],coverage:[]},model={status:'collecting'},map,markers,stationMarker,rings,line,chart,selectedId=null,heatSelection=null,picking=false,loadError='',mapWarning='',refreshing=false,hasLiveData=false;
const markerById=new Map();
function addOptions(id,values){if(window.signalReplayFrame&&(id==='filter-mode'||id==='filter-source')){const key=id==='filter-mode'?'mode':'source';values=[...new Set([...values,...window.signalReplayFrame.spots.map(s=>s[key])])].sort();}const s=$(id),old=s.value;while(s.options.length>1)s.remove(1);for(const v of values){const o=el('option',v);o.value=v;s.append(o);}if([...s.options].some(o=>o.value===old))s.value=old;}
addOptions('filter-band',BANDS);BUCKETS.forEach((b,i)=>{const o=el('option',b);o.value=i;$('heat-distance').append(o);});
$('legend').append(...BANDS.map(b=>{const n=el('span',b);n.style.setProperty('--color',color(b));return n;}));
function announce(message){txt('notice',message);$('notice').hidden=!message;}
function initMap(){
 if(!window.L){$('map').append(el('p','Map library unavailable. Check your connection; the activation list and station controls still work.','empty'));return;}
 map=L.map('map',{worldCopyJump:true,zoomAnimation:false,fadeAnimation:false,markerZoomAnimation:false}).setView([station.latitude,station.longitude],4);
 const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
 let errors=0;tiles.on('tileerror',()=>{if(++errors===4){mapWarning='Map tiles could not load. Activation locations, filters, and the list remain available.';renderConditions();}});
 markers=(L.markerClusterGroup?L.markerClusterGroup({animate:false,maxClusterRadius:40,iconCreateFunction:c=>L.divIcon({html:String(c.getChildCount()),className:'cluster',iconSize:[34,34]})}):L.layerGroup()).addTo(map);
 rings=L.layerGroup().addTo(map);
 stationMarker=L.marker([station.latitude,station.longitude],{icon:L.divIcon({html:'<span class="station-marker"></span>',className:'',iconSize:[20,20]}),zIndexOffset:1000}).addTo(map);
 map.on('click',e=>{if(!picking)return;setStation({...station,name:'Map-selected station',latitude:e.latlng.lat,longitude:((e.latlng.lng+540)%360)-180});togglePick(false);});
 updateStation();
}
function togglePick(value){picking=value;$('pick-location').setAttribute('aria-pressed',value);txt('pick-location',value?'Click map to place station':'Set station on map');if(map)map.getContainer().style.cursor=value?'crosshair':'';}
function updateStation(recenter=false){
 window.updateStationPhoto?.(station);
 txt('home-station-name',station.name);txt('home-grid',coordsToGrid(station.latitude,station.longitude)+' / EARTH');txt('hero-title',station.name);txt('hero-grid',coordsToGrid(station.latitude,station.longitude));txt('hero-coordinates',`${Math.abs(station.latitude).toFixed(3)}° ${station.latitude<0?'S':'N'} / ${Math.abs(station.longitude).toFixed(3)}° ${station.longitude<0?'W':'E'}`);
 txt('station-label',(station.callsign?station.callsign+' · ':'')+station.name+' ↗');txt('station-name',station.name);txt('station-coordinates',`${station.latitude.toFixed(4)}°, ${station.longitude.toFixed(4)}°`);txt('station-grid',coordsToGrid(station.latitude,station.longitude));
 if(!map)return;stationMarker.setLatLng([station.latitude,station.longitude]).bindPopup(el('strong',station.callsign||station.name));rings.clearLayers();
 document.querySelectorAll('.ring:checked').forEach(input=>{const km=Number(input.value);L.circle([station.latitude,station.longitude],{radius:km*1000,color:'#2a5219',weight:1.4,opacity:.45,fill:false,dashArray:'4 6',interactive:false}).addTo(rings);const ringLabel=destination(station,km);L.marker(ringLabel,{interactive:false,icon:L.divIcon({html:`<span style="color:#2a5219;font:9px monospace;white-space:nowrap">${km.toLocaleString()} km</span>`,className:'',iconSize:[70,12]})}).addTo(rings);});
 if(recenter&&$('follow').checked)map.panTo([station.latitude,station.longitude],{animate:false});
}
function setStation(s){if(!safeStation(s))throw Error('Coordinates must be within ±90 latitude and ±180 longitude.');station=s;save('signalscope.station',s);selectedId=null;updateStation(true);render();}
function withGeo(spots){return spots.filter(s=>s&&s.spotTime&&s.band).map(s=>({...s,...geo(station,s)}));}
function passes(s,{ignoreBand=false,ignoreAge=false,ignoreHeat=false,clock=Date.now()}={}){
 const q=$('search').value.trim().toLowerCase(),b=$('filter-band').value;
 if(!ignoreBand&&b&&s.band!==b)return false;
 if($('filter-mode').value&&s.mode!==$('filter-mode').value)return false;
 if($('filter-source').value&&s.source!==$('filter-source').value)return false;
 if(q&&!`${s.activator} ${s.name} ${s.reference}`.toLowerCase().includes(q))return false;
 const min=Number($('min-distance').value),max=Number($('max-distance').value);
 if(s.distance===null&&(min>0||max<20020))return false;
 if(s.distance!==null&&(s.distance<min||s.distance>max))return false;
 if(!ignoreAge&&Math.max(0,Math.floor((clock-Date.parse(s.spotTime))/60000))>Number($('filter-age').value))return false;
 if(!ignoreHeat&&heatSelection&&(new Date(s.spotTime).getUTCHours()!==heatSelection.hour||($('heat-distance').value!=='all'&&String(s.bucket)!==$('heat-distance').value)))return false;
 return true;
}
function filteredSpots(){
 const replay=window.signalReplayFrame;
 const source=replay?replay.spots:heatSelection?history.spots.filter(s=>Date.parse(s.spotTime)>=Date.now()-Number($('heat-range').value)*3600000):latest.spots;
 const rows=withGeo(source).filter(s=>passes(s,{ignoreAge:Boolean(heatSelection),ignoreHeat:Boolean(replay),clock:replay?Date.parse(replay.capturedAt):Date.now()}));
 const sort=$('sort').value;rows.sort((a,b)=>sort==='closest'?(a.distance??Infinity)-(b.distance??Infinity):sort==='farthest'?(b.distance??-1)-(a.distance??-1):sort==='band'?BANDS.indexOf(a.band)-BANDS.indexOf(b.band):sort==='snr'?(b.snr_db??-Infinity)-(a.snr_db??-Infinity):Date.parse(b.spotTime)-Date.parse(a.spotTime));return rows;
}
function popup(s){
 const box=el('div');box.append(el('div',s.activator,'popup-title'),el('div',s.name));const g=el('div',undefined,'popup-grid');
 const pairs=[['Park',s.reference],['Frequency',`${s.frequency} kHz · ${s.band}`],['Mode',s.mode],['Distance',`${fmt(s.distance)} km / ${fmt(s.distance===null?null:s.distance*.621371)} mi`],['Bearing',`${fmt(s.bearing)}° ${s.direction}`],['SNR',s.snr_db===null?'Not reported':`${s.snr_db} dB (reporting receiver)`],['Spotted',`${time(s.spotTime)} · ${listAge(s.spotTime)}m ago`],['Source',s.source]];
 pairs.forEach(([a,b])=>g.append(el('span',a),el('span',b)));box.append(g);
 if(/^[A-Z0-9]+-\d+$/.test(s.reference)){const a=el('a','View park on POTA ↗');a.href='https://pota.app/#/park/'+encodeURIComponent(s.reference);a.target='_blank';a.rel='noopener';box.append(a);}return box;
}
function drawBearing(s){
 if(!map)return;if(line){map.removeLayer(line);line=null;}
 if(s?.distance!==null&&s&&$('bearing-line').checked)line=L.polyline(segmentLine(station,s),{color:color(s.band),weight:1.7,dashArray:'5 7',opacity:.85}).addTo(map);
}
function selectSpot(s){
 selectedId=s.spotId;document.querySelectorAll('#activation-list tr').forEach(r=>r.classList.toggle('selected',r.dataset.id===s.spotId));
 drawBearing(s);if(!map||s.distance===null)return;
 markerById.forEach((m,id)=>m.setRadius(id===s.spotId?8:5));const marker=markerById.get(s.spotId);
 if(marker){const open=()=>{
   // Cluster expansion can finish after a filter or refresh removes this marker.
   if(selectedId!==s.spotId||markerById.get(s.spotId)!==marker)return;
   map.panTo(marker.getLatLng(),{animate:false});marker.openPopup();
 };if(markers.zoomToShowLayer)markers.zoomToShowLayer(marker,open);else open();}
}
function renderMap(rows){if(!map)return;map.closePopup?.();markers.clearLayers();markerById.clear();if(line){map.removeLayer(line);line=null;}
 let count=0;for(const s of rows){if(s.distance===null)continue;count++;const marker=L.circleMarker([s.latitude,s.longitude],{radius:selectedId===s.spotId?8:5,color:color(s.band),fillColor:color(s.band),fillOpacity:.85,weight:1.5}).bindPopup(popup(s));marker.on('click',()=>selectSpot(s));markerById.set(s.spotId,marker);markers.addLayer(marker);}txt('map-count',`${count} mapped · ${rows.length-count} without coordinates`);
 const selected=rows.find(s=>s.spotId===selectedId);if(!selected)selectedId=null;drawBearing(selected);
}
function renderList(rows){txt('log-title-text',window.signalReplayFrame?'Recorded signals':'Live signals');const body=$('activation-list');body.replaceChildren();txt('list-count',`/ ${rows.length}`);$('list-empty').hidden=rows.length>0;txt('list-empty',latest.sources.pota?.last_success?'No observations match these filters. Try another band or distance range.':'No observations yet. Run the collector to load real POTA data.');
 for(const s of rows){const tr=el('tr');tr.dataset.id=s.spotId;tr.classList.toggle('selected',s.spotId===selectedId);const first=el('td'),button=el('button',s.activator);button.addEventListener('click',()=>selectSpot(s));const pin=el('button','＋ Pin','spot-pin');pin.type='button';pin.setAttribute('aria-label',`Pin ${s.activator} to your contact board`);pin.onclick=()=>window.pinSignalSpot?.(s);first.append(button,el('small',`${s.reference} · ${s.name}`),pin);const band=el('td'),pill=el('span',s.band,'band-pill');pill.style.setProperty('--color',color(s.band));band.append(pill,el('small',`${s.frequency} kHz`));const distance=el('td',`${fmt(s.distance)} km`);distance.append(el('small',`${fmt(s.bearing)}° ${s.direction}`));const spotted=el('td',`${listAge(s.spotTime)}m ago`);spotted.append(el('small',time(s.spotTime)));tr.append(first,band,el('td',s.mode),distance,el('td',s.snr_db==null?'N/A':`${s.snr_db} dB`),spotted);body.append(tr);}
 $('time-selection').hidden=!heatSelection;if(heatSelection){const b=el('button','Clear time selection');b.onclick=()=>{heatSelection=null;render();};$('time-selection').replaceChildren(el('span',`Exploring historical ${String(heatSelection.hour).padStart(2,'0')}:00 UTC observations · `),b);}
}
function renderConditions(){
 const rows=withGeo(latest.spots).filter(s=>age(s.spotTime)<=120),counts=BANDS.map(b=>[b,rows.filter(s=>s.band===b).length]).sort((a,b)=>b[1]-a[1]);
 txt('metric-spots',latest.sources.pota?.last_success?rows.length:'N/A');txt('metric-bands',latest.sources.pota?.last_success?counts.filter(x=>x[1]).length:'N/A');txt('metric-top',counts[0]?.[1]?`${counts[0][0]} has the most observations`:'No active bands observed');txt('metric-flux',latest.solar_flux??'N/A');txt('metric-kp',latest.kp??'N/A');
 txt('flux-context',latest.solar_flux==null?'NOAA observation unavailable':latest.solar_flux>=120?'Elevated flux may support higher HF bands':'Higher bands may have less solar support');txt('kp-context',latest.kp==null?'NOAA observation unavailable':latest.kp>=5?'Disturbed · HF paths may be disrupted':latest.kp>=3?'Unsettled · path conditions vary':'Relatively calm geomagnetic activity');
 const recent=rows.slice().sort((a,b)=>Date.parse(b.spotTime)-Date.parse(a.spotTime))[0];txt('home-recent-call',recent?.activator||'N/A');txt('home-recent-detail',recent?`${recent.band} / ${recent.mode} / ${fmt(geo(station,recent).distance)} km away`:'no recent observations');$('home-recent').hidden=!hasLiveData||!recent;$('home-recent').disabled=!recent;
 const strips=$('home-band-strips');strips.replaceChildren(...counts.slice(0,5).filter(([,n])=>n).map(([b,n])=>{const row=el('span',undefined,'zine-band-row');row.append(el('span',b),el('strong',String(n)));return row;}));if(!strips.children.length)strips.append(el('span','awaiting fresh spots'));
 txt('home-archive-summary',`${history.spots.length.toLocaleString()} archived observations`);
 const health=status(latest.sources.pota);const initializing=refreshing&&!hasLiveData;txt('home-live-summary',initializing?'Loading live data':health==='Fresh'?(rows.length?`${rows.length} POTA spots · updated ${age(latest.sources.pota.last_success)}m ago`:'No recent POTA spots reported'):'Waiting for fresh observations');txt('live-status',initializing?'● LOADING':`● ${health==='Fresh'?'FRESH OBSERVATIONS':health.toUpperCase()}`);$('live-status').classList.toggle('stale',!initializing&&health!=='Fresh');txt('freshness',`POTA ${time(latest.sources.pota?.last_success)}`);
 const warnings=[];if(mapWarning)warnings.push(mapWarning);if(loadError)warnings.push(loadError);if(initializing)warnings.push('Loading live data…');else if(health!=='Fresh')warnings.push(`${health} POTA data. ${health==='Unavailable'?'Run the collector or enable GitHub Actions.':'Showing the last successful observations.'}`);if(heatSelection)warnings.push('Historical exploration is active; the map and list show the selected UTC hour.');announce(warnings.join(' '));
 const box=$('source-health');box.replaceChildren();for(const [key,name] of [['pota','POTA spots'],['solar_flux','NOAA flux'],['kp','NOAA Kp']]){const source=latest.sources[key];const row=el('div',undefined,'source-row');row.append(el('span',name),el('span',status(source)));box.append(row,el('div',`Success: ${time(source?.last_success)}`,'source-times'));if(source?.observed_at)box.append(el('div',`Observation: ${time(source.observed_at)}`,'source-times'));if(key==='pota'&&Number.isInteger(source?.received_count))box.append(el('div',`Feed: ${source.received_count} rows · ${source.accepted_count} unique · ${source.rejected_count} invalid · ${source.duplicate_count} duplicates`,'source-times'));}
}
function targetMatches(s){const target=$('target').value;return s.distance!==null&&(target==='all'||target==='custom'&&s.distance>=Number($('target-min').value)&&s.distance<=Number($('target-max').value)||String(s.bucket)===target);}
function recentCoverage(){const now=Date.now();return [0,1,2,3].every(i=>history.coverage.filter(c=>{const a=now-Date.parse(c.time);return a>=i*1800000&&a<(i+1)*1800000;}).length>=2);}
function renderRecommendation(){
 const rows=withGeo(latest.spots).filter(s=>age(s.spotTime)<=60&&targetMatches(s));const ranked=BANDS.map(b=>({band:b,count:rows.filter(s=>s.band===b).length})).sort((a,b)=>b.count-a.count);const best=ranked[0];
 $('recommend-band').replaceChildren(document.createTextNode(best.count?best.band:'N/A'),el('span',best.count?'STRONGEST OBSERVED ACTIVITY':'INSUFFICIENT OBSERVATIONS'));
 const context=`Solar flux ${latest.solar_flux??'unavailable'} · Kp ${latest.kp??'unavailable'}.`;
 txt('recommend-reason',best.count?`${best.band} has ${best.count} observed spot${best.count===1?'':'s'} in your target range in the latest snapshot, spotted within the past hour. ${status(latest.sources.pota)!=='Fresh'?'Source is delayed or stale; refresh before relying on this guide.':''}`:'No recent geolocated spots in your target range. Try a wider range or check again after collection.');
 const now=Date.now(),historical=withGeo(history.spots).filter(s=>s.band===best.band&&targetMatches(s));const current=historical.filter(s=>now-Date.parse(s.spotTime)<=3600000).length,previous=historical.filter(s=>now-Date.parse(s.spotTime)>3600000&&now-Date.parse(s.spotTime)<=7200000).length;
 const covered=recentCoverage();
 txt('recommend-meta',`${context}${ranked[1].count?` Runner-up: ${ranked[1].band} · ${ranked[1].count} spot${ranked[1].count===1?'':'s'}.`:''}${covered?` Last hour ${current} vs previous ${previous}.`:''}`);
}
function renderBands(){txt('band-coverage',recentCoverage()?'Distance strips: local → worldwide. Counts reflect observed activity, not propagation.':'Hourly trends need more collection coverage. Distance strips run from local to worldwide.');const rows=withGeo(latest.spots).filter(s=>passes(s,{ignoreBand:true,ignoreHeat:true}));$('band-cards').replaceChildren(...BANDS.map(b=>{const r=rows.filter(s=>s.band===b),dist=r.filter(s=>s.distance!==null).map(s=>s.distance).sort((a,b)=>a-b),snr=r.filter(s=>s.source?.toUpperCase().includes('RBN')&&s.snr_db!=null).map(s=>s.snr_db),button=el('button',undefined,'band-card');button.style.setProperty('--color',color(b));button.setAttribute('aria-pressed',String($('filter-band').value===b));button.append(el('strong',b),el('span',!latest.sources.pota?.last_success?'No data':r.length>=5?'Active':r.length?'Marginal':'Quiet','band-status'),el('span',latest.sources.pota?.last_success?`${r.length} observed spots`:'Awaiting collection','band-count'));
 const median=dist.length?(dist[Math.floor((dist.length-1)/2)]+dist[Math.ceil((dist.length-1)/2)])/2:null;button.append(el('small',`Median ${fmt(median)} km`),el('small',`RBN SNR ${snr.length?(snr.reduce((a,b)=>a+b,0)/snr.length).toFixed(1)+' dB':'N/A'}`));
 const past=withGeo(history.spots).filter(s=>s.band===b&&passes(s,{ignoreBand:true,ignoreAge:true,ignoreHeat:true})),recent=past.filter(s=>age(s.spotTime)<60).length,previous=past.filter(s=>age(s.spotTime)>=60&&age(s.spotTime)<120).length;if(recentCoverage())button.append(el('small',`1h ${recent} / prior ${previous}`));const bars=el('div',undefined,'bucket-bars');for(let i=0;i<5;i++){const bar=el('i');bar.style.opacity=String(.12+.88*r.filter(s=>s.bucket===i).length/Math.max(1,r.length));bar.title=`${BUCKETS[i]}: ${r.filter(s=>s.bucket===i).length}`;bars.append(bar);}button.append(bars);button.title=`${b} · flux ${latest.solar_flux??'unavailable'}, Kp ${latest.kp??'unavailable'}. Activity status only; no claim of band openness.`;button.onclick=()=>{const toggledOff=$('filter-band').value===b;$('filter-band').value=toggledOff?'':b;heatSelection=null;render();if(!toggledOff)switchTab('log');};return button;}));}
function historicalRows(hours){const cut=Date.now()-hours*3600000,bucket=$('heat-distance').value;return withGeo(history.spots).filter(s=>Date.parse(s.spotTime)>=cut&&passes(s,{ignoreAge:true,ignoreHeat:true})&&(bucket==='all'||String(s.bucket)===bucket));}
function observedWindow(t){return history.windows.find(w=>Date.parse(w.time)===t)?.observed;}
let chartVisible=new Set(['Total']),chartScope=null;
function renderChart(){if(!window.Chart){$('chart-fallback').hidden=false;return;}
 const end=Math.floor(Date.now()/1800000)*1800000,rows=historicalRows(48),times=Array.from({length:96},(_,i)=>end-(95-i)*1800000),labels=times.map(t=>new Date(t).toLocaleString(undefined,{...($('chart-zone').value==='utc'?{timeZone:'UTC'}:{}),month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}));
 const recorded=times.filter(t=>observedWindow(t)).length;txt('chart-coverage',`${recorded} of 96 half-hour windows recorded. Each point counts unique observed spots; gaps mean missing collection coverage.`);
 const sparse=recorded===0;if(sparse){const since=history.first_observation?new Date(history.first_observation).toLocaleDateString():'recently';txt('activity-since',since);}$('activity-no-history').hidden=!sparse;$('activity-chart').hidden=sparse;$('chart-series').hidden=sparse;if(sparse)return;
 const band=$('filter-band').value,available=band?[band]:BANDS.filter(b=>rows.some(s=>s.band===b));
 if(chartScope!==band){chartVisible=new Set(['Total',...(band?[band]:[])]);chartScope=band;}
 const datasets=[{label:'Total',data:times.map(t=>observedWindow(t)?rows.filter(s=>Date.parse(s.spotTime)>=t&&Date.parse(s.spotTime)<t+1800000).length:null),borderColor:'#202020',borderWidth:2,pointRadius:3,pointHoverRadius:5,tension:.2,hidden:!chartVisible.has('Total')},...available.map(b=>({label:b,data:times.map(t=>observedWindow(t)?rows.filter(s=>s.band===b&&Date.parse(s.spotTime)>=t&&Date.parse(s.spotTime)<t+1800000).length:null),borderColor:color(b),borderWidth:1.5,pointRadius:3,pointHoverRadius:5,tension:.2,hidden:!chartVisible.has(b)}))];
 const controls=$('chart-series'),focusedLabel=controls.contains?.(document.activeElement)?document.activeElement.getAttribute('aria-label'):null;controls.replaceChildren();
 datasets.forEach((series,index)=>{
  const button=el('button',undefined,'series-toggle');button.type='button';button.setAttribute('aria-pressed',String(!series.hidden));button.setAttribute('aria-label',series.label);button.setAttribute('tabindex',index===0?'0':'-1');button.style.setProperty('--series-color',series.borderColor);
  const dot=el('span',undefined,'series-dot');dot.setAttribute('aria-hidden','true');const check=el('span',series.hidden?'+':'✓','series-check');check.setAttribute('aria-hidden','true');button.append(dot,el('span',series.label),check);
  button.onclick=()=>{if(chartVisible.has(series.label))chartVisible.delete(series.label);else chartVisible.add(series.label);renderChart();Array.from(controls.children).forEach((item,i)=>item.setAttribute('tabindex',i===index?'0':'-1'));controls.children[index]?.focus();};
  button.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();e.stopPropagation();const i=e.key==='Home'?0:e.key==='End'?datasets.length-1:(index+(e.key==='ArrowRight'?1:-1)+datasets.length)%datasets.length;Array.from(controls.children).forEach((item,n)=>item.setAttribute('tabindex',n===i?'0':'-1'));controls.children[i].focus();});controls.append(button);
 });
 if(focusedLabel){const focused=Array.from(controls.children).find(b=>b.getAttribute('aria-label')===focusedLabel)||controls.children[0];Array.from(controls.children).forEach(b=>b.setAttribute('tabindex',b===focused?'0':'-1'));focused?.focus();}
 if(chart){chart.data={labels,datasets};chart.update('none');}else chart=new Chart($('activity-chart'),{type:'line',data:{labels,datasets},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},plugins:{legend:{display:false},tooltip:{backgroundColor:'#202020',padding:12,cornerRadius:8,titleFont:{family:'Arial',size:12},bodyFont:{family:'Arial',size:12}}},scales:{x:{ticks:{color:'#777777',maxTicksLimit:4,maxRotation:0,minRotation:0,callback:function(value){return String(this.getLabelForValue(value)).split(', ');},font:{family:'monospace',size:10}},grid:{display:false}},y:{beginAtZero:true,ticks:{color:'#777777',precision:0,font:{family:'monospace',size:10}},grid:{color:'#eeeeee'}}}}});
}

function renderHeatmap(){const hours=Number($('heat-range').value),rows=historicalRows(hours),cut=Date.now()-hours*3600000,coverage=history.coverage.filter(c=>Date.parse(c.time)>=cut);
 const sparse=coverage.length===0;if(sparse){const since=history.first_observation?new Date(history.first_observation).toLocaleDateString():'recently';txt('heatmap-since',since);}$('heatmap-no-history').hidden=!sparse;$('heatmap').hidden=sparse;if(sparse)return;
 const counts=BANDS.map(b=>Array.from({length:24},(_,h)=>rows.filter(s=>s.band===b&&new Date(s.spotTime).getUTCHours()===h).length)),max=Math.max(1,...counts.flat()),grid=el('div',undefined,'heat-grid');grid.append(el('span','UTC','heat-label'));for(let h=0;h<24;h++)grid.append(el('span',String(h).padStart(2,'0'),'heat-label'));
 BANDS.forEach((b,i)=>{const label=el('span',b,'heat-label');label.style.color=color(b);grid.append(label);for(let h=0;h<24;h++){const observed=coverage.some(c=>new Date(c.time).getUTCHours()===h),n=counts[i][h],cell=el('button',observed?String(n):'N/A','heat-cell'+(observed?'':' unobserved')+(heatSelection?.hour===h&&$('filter-band').value===b?' active':''));cell.style.setProperty('--intensity',String(n?Math.max(.18,Math.sqrt(n/max)*.85):0));const description=`${b}, ${String(h).padStart(2,'0')}:00 UTC · ${observed?n+' unique spots':'No collection coverage'} · last ${hours} hours · ${$('heat-distance').selectedOptions[0].textContent}`;cell.title=description;cell.setAttribute('aria-label',description);cell.disabled=!observed;cell.onclick=()=>{leaveReplayForLive();$('filter-band').value=b;heatSelection={hour:h};render();switchTab('log');};grid.append(cell);}});$('heatmap').replaceChildren(grid);
 const first=history.first_observation?Date.parse(history.first_observation):Date.now();$('heat-range').options[2].disabled=Date.now()-first<7*86400000;
}
function renderModel(){const box=$('model-output');box.replaceChildren();if(model.status!=='ready'){box.append(el('div','Collecting POTA history','model-wait'),el('p',model.reason||'At least seven days of usable history are required.'),el('p','The pipeline trains daily after its history and coverage checks pass. No predictions are displayed before then.','fine-print'));return;}
 const reference=model.reference_station||DEFAULT;const delta=geo(station,reference).distance;
 if(delta>50){box.append(el('p','Model available for the Troy reference station. Your station is outside its validated geographic scope. Activity recommendations above remain station-relative.'));return;}
 if(status(latest.sources.solar_flux)!=='Fresh'||status(latest.sources.kp)!=='Fresh'||!Number.isFinite(latest.solar_flux)||!Number.isFinite(latest.kp)||Date.now()-Date.parse(model.trained_at)>7*86400000){box.append(el('p','Predictions paused: a recent model and fresh NOAA sources are required.'));return;}
 const target=$('target').value;if(!/^[0-4]$/.test(target)){box.append(el('p','Select a standard distance range in “What band should I try?” to view activity likelihoods.'));return;}
 box.append(el('p',`${BUCKETS[Number(target)]} · Troy reference model · current UTC conditions`));const cards=el('div',undefined,'model-bands');BANDS.map(b=>({band:b,p:probability(model,b,Number(target),latest.solar_flux,latest.kp)})).sort((a,b)=>b.p-a.p).forEach(r=>{const cell=el('div',r.band);cell.append(el('strong',(r.p*100).toFixed(0)+'%'));cards.append(cell);});box.append(cards,el('p',`Held-out samples: ${model.test_samples.toLocaleString()} · Brier: ${model.metrics.brier_score.toFixed(3)} · baseline: ${model.baseline_metrics.brier_score.toFixed(3)} · accuracy: ${(100*model.metrics.accuracy).toFixed(1)}% · precision: ${model.metrics.precision.toFixed(3)} · recall: ${model.metrics.recall.toFixed(3)}`,'fine-print'),el('p',model.caveat,'fine-print'));
}
function renderFilterSummary(){
 const active=$('active-filter-list');active.replaceChildren();let extra=0;
 const add=(label,clear)=>{const button=el('button',label+' ×','filter-chip');button.type='button';button.setAttribute('aria-label','Clear '+label);button.onclick=()=>{clear();render();};active.append(button);};
 for(const [id,label] of [['filter-band','Band'],['filter-mode','Mode'],['filter-source','Source']])if($(id).value){if(id==='filter-source')extra++;add(`${label}: ${$(id).value}`,()=>{$(id).value='';if(id==='filter-band')heatSelection=null;});}
 if($('search').value.trim())add('Find: '+$('search').value.trim(),()=>{$('search').value='';});
 if(Number($('min-distance').value)!==0||Number($('max-distance').value)!==20020){extra++;add(`${$('min-distance').value}–${$('max-distance').value} km`,()=>{$('min-distance').value=0;$('max-distance').value=20020;});}
 if(Number($('filter-age').value)!==120){extra++;add('Age: '+($('filter-age').selectedOptions[0]?.textContent||$('filter-age').value+' min'),()=>{$('filter-age').value='120';});}
 txt('extra-filter-count',extra?`${extra} set`:'');txt('filter-short-summary',active.children.length?`${active.children.length} set`:'All bands · all modes');active.hidden=active.children.length===0;$('reset').disabled=active.hidden&&!heatSelection;
}
function renderSignalWorkspace(){const rows=filteredSpots();renderMap(rows);renderList(rows);}
function render(){renderFilterSummary();updateStation();renderConditions();renderSignalWorkspace();renderRecommendation();renderBands();renderChart();renderHeatmap();renderModel();}
window.setSignalReplayFrame=frame=>{
 try{
  if(frame&&!Number.isFinite(Date.parse(frame.capturedAt)))throw Error('Invalid recording time');
  window.signalReplayFrame=frame?{...frame,spots:parseLatest({spots:frame.spots,sources:{}}).spots}:null;
  const hadHeat=Boolean(heatSelection),previousMode=$('filter-mode').value,previousSource=$('filter-source').value;selectedId=null;heatSelection=null;$('replay-active').hidden=!frame;
  txt('replay-active-text',frame?'Recorded '+time(frame.capturedAt)+'. Map and list only; other views stay live.':'');
  addOptions('filter-mode',[...new Set(latest.spots.map(s=>s.mode))].sort());addOptions('filter-source',[...new Set(latest.spots.map(s=>s.source))].sort());
  if(previousMode!==$('filter-mode').value||previousSource!==$('filter-source').value)render();else{renderSignalWorkspace();if(hadHeat)renderHeatmap();}return true;
 }catch{announce('This recording could not be opened. Live data is unaffected.');return false;}
};
function leaveReplayForLive(){if(window.signalReplayFrame){window.cancelSignalReplay?.();window.setSignalReplayFrame(null);}}

async function load(){if(refreshing)return;refreshing=true;$('refresh').disabled=true;$('refresh').setAttribute('aria-busy','true');let failures=[];
 await Promise.all(['latest','history','model'].map(async name=>{try{const r=await fetch(`data/${name}.json?t=${Math.floor(Date.now()/60000)}`,{cache:'no-store'});if(!r.ok)throw Error(`HTTP ${r.status}`);const value=await r.json();if(name==='latest'){const valid=parseLatest(value);if(!latest.sources.pota?.last_success||Date.parse(valid.sources.pota?.last_success)>=Date.parse(latest.sources.pota.last_success))latest=valid;addOptions('filter-mode',[...new Set(latest.spots.map(s=>s.mode))].sort());addOptions('filter-source',[...new Set(latest.spots.map(s=>s.source))].sort());}else if(name==='history'){history=parseHistory(value);}else model=parseModel(value);}catch(e){failures.push(`${name}: ${e.message}`);}}));render();if(window.fetchRadioSnapshot){try{const live=await window.fetchRadioSnapshot(latest);latest=live.latest;hasLiveData=true;failures.push(...live.errors);addOptions('filter-mode',[...new Set(latest.spots.map(s=>s.mode))].sort());addOptions('filter-source',[...new Set(latest.spots.map(s=>s.source))].sort());}catch(error){failures.push(`Live refresh: ${error.message}`);}}
 loadError=failures.length?`Dataset refresh failed (${failures.join('; ')}).` : '';refreshing=false;$('refresh').disabled=false;$('refresh').setAttribute('aria-busy','false');render();window.recordRadioSnapshot?.(latest);window.updateParkTrip?.(latest);}
window.openParkOnMap=(reference,band='')=>{leaveReplayForLive();heatSelection=null;['filter-mode','filter-source'].forEach(id=>$(id).value='');$('search').value=reference;$('filter-band').value=band;$('filter-age').value=120;$('min-distance').value=0;$('max-distance').value=20020;render();switchTab('log');window.setSignalLayout?.('map');const spot=withGeo(latest.spots).find(s=>s.reference===reference&&(!band||s.band===band));if(spot)selectSpot(spot);};
window.setSignalLayout=layout=>{if(!['map','list','split'].includes(layout))return;document.body.dataset.signalLayout=layout;for(const view of ['map','list'])$('signal-view-'+view).setAttribute('aria-pressed',String(layout===view));setTimeout(()=>map?.invalidateSize(),0);};
$('signal-view-map').onclick=()=>window.setSignalLayout('map');$('signal-view-list').onclick=()=>window.setSignalLayout('list');
window.showRadioBand=band=>{if(!BANDS.includes(band))return;$('filter-band').value=band;heatSelection=null;render();switchTab('bands');};
$('refresh').onclick=load;
['filter-band','filter-mode','filter-source','filter-age','min-distance','max-distance','sort','heat-range','heat-distance','chart-zone'].forEach(id=>$(id).addEventListener('change',()=>{if(id==='filter-band')heatSelection=null;render();}));let searchTimer;$('search').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(render,200);};
const updateTarget=()=>{$('custom-range').hidden=$('target').value!=='custom';renderRecommendation();renderModel();};['target','target-min','target-max'].forEach(id=>$(id).onchange=updateTarget);['target-min','target-max'].forEach(id=>$(id).addEventListener('input',updateTarget));['min-distance','max-distance'].forEach(id=>$(id).addEventListener('input',render));
$('reset').onclick=()=>{['filter-band','filter-mode','filter-source','search'].forEach(id=>$(id).value='');$('min-distance').value=0;$('max-distance').value=20020;$('filter-age').value=120;heatSelection=null;render();};
$('recenter').onclick=()=>map?.setView([station.latitude,station.longitude],4,{animate:false});$('pick-location').onclick=()=>togglePick(!picking);document.querySelectorAll('.ring').forEach(n=>n.onchange=()=>updateStation());$('bearing-line').onchange=()=>renderMap(filteredSpots());
let expandedMap=false;
function expandMap(value){
 expandedMap=value;document.querySelector('.map-panel').classList.toggle('expanded-map',value);
 document.body.style.overflow=value?'hidden':'';
 txt('map-fullscreen',value?'⤡ Exit expanded map':'⤢ Fullscreen');
 $('map-fullscreen').setAttribute('aria-pressed',String(value));setTimeout(()=>map?.invalidateSize(),0);
}
$('map-fullscreen').onclick=async()=>{
 if(expandedMap){expandMap(false);return;}
 try{if(document.fullscreenElement)await document.exitFullscreen();else await document.querySelector('.map-panel').requestFullscreen();setTimeout(()=>map?.invalidateSize(),100);}
 catch{expandMap(true);}
};
document.addEventListener('fullscreenchange',()=>setTimeout(()=>map?.invalidateSize(),100));
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&expandedMap)expandMap(false);});
function openStation(){cancelLocation();$('location-help').hidden=true;txt('station-error','');$('station-lat').value=station.latitude;$('station-lon').value=station.longitude;$('location-name').value=station.name;$('station-call').value=station.callsign||'';$('grid-input').value=coordsToGrid(station.latitude,station.longitude);$('station-dialog').showModal();}
$('station-open').onclick=openStation;$('station-edit').onclick=openStation;['station-close','station-cancel'].forEach(id=>$(id).onclick=()=>{cancelLocation();$('station-dialog').close();});$('station-dialog').addEventListener('cancel',cancelLocation);
$('station-form').onsubmit=e=>{e.preventDefault();try{cancelLocation();setStation({name:$('location-name').value.trim()||'My station',callsign:$('station-call').value.trim(),latitude:Number($('station-lat').value),longitude:Number($('station-lon').value)});$('station-dialog').close();}catch(err){txt('station-error',err.message);}};
function applyCoords(s){$('station-lat').value=s.latitude;$('station-lon').value=s.longitude;if(s.name)$('location-name').value=s.name;$('grid-input').value=coordsToGrid(s.latitude,s.longitude);txt('station-error','');}
$('grid-apply').onclick=()=>{try{applyCoords({...gridToCoords($('grid-input').value),name:$('grid-input').value.toUpperCase()+' grid center'});}catch(err){txt('station-error',err.message);}};
let locating=false,locationAttempt=0;
function cancelLocation(){locationAttempt++;locating=false;$('geolocate').disabled=false;txt('geolocate','⌖ Use my device location');}
$('geolocate').onclick=()=>{
 if(locating)return;
 $('location-help').hidden=true;
 if(window.isSecureContext===false){txt('station-error','Device location needs HTTPS or localhost.');$('location-help').hidden=false;return;}
 if(!navigator.geolocation){txt('station-error','This browser does not provide device location.');$('location-help').hidden=false;return;}
 const attempt=++locationAttempt;locating=true;$('geolocate').disabled=true;txt('geolocate','Finding your location…');txt('station-error','Allow location access when your browser asks.');
 const finish=()=>{locating=false;$('geolocate').disabled=false;txt('geolocate','⌖ Use my device location');};
 const watchdog=setTimeout(()=>{if(attempt!==locationAttempt)return;locationAttempt++;finish();txt('station-error','No location response from this browser. Check location permissions, or try Chrome or Safari.');$('location-help').hidden=false;},25000);
 navigator.geolocation.getCurrentPosition(pos=>{if(attempt!==locationAttempt)return;clearTimeout(watchdog);try{const next={latitude:pos.coords.latitude,longitude:pos.coords.longitude,name:'Device location',callsign:$('station-call').value.trim()};if(!safeStation(next))throw Error('Your device returned invalid coordinates.');applyCoords(next);setStation(next);finish();txt('station-error','Station updated to your device location.');}catch(error){finish();txt('station-error',error.message);}},error=>{if(attempt!==locationAttempt)return;clearTimeout(watchdog);finish();txt('station-error',error.code===1?'Location could not be obtained: permission is blocked. Allow location for this site and browser in your system settings.':error.code===3?'Location timed out. Try again near a window, or search your city.':'Your device could not determine a location. Check system Location Services, then try again.');$('location-help').hidden=false;},{enableHighAccuracy:false,timeout:15000,maximumAge:60000});
};
$('hero-locate').onclick=()=>{openStation();$('geolocate').click();};
// Nominatim forbids client-side autocomplete. Only explicit searches are sent.
let lastGeocode=0,geocodeBusy=false;const cache=Object.assign(Object.create(null),stored('signalscope.geocodes',{}));
$('location-query').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('location-search').click();}};
$('location-search').onclick=async()=>{const q=$('location-query').value.trim();if(q.length<3){txt('station-error','Enter at least three characters.');return;}if(geocodeBusy)return;geocodeBusy=true;$('location-search').disabled=true;
 try{let results=cache[q];if(!results){const wait=Math.max(0,1100-(Date.now()-lastGeocode));if(wait)await new Promise(r=>setTimeout(r,wait));lastGeocode=Date.now();const url=new URL('https://nominatim.openstreetmap.org/search');url.search=new URLSearchParams({q,format:'jsonv2',limit:'5'});const r=await fetch(url);if(!r.ok)throw Error('Search service unavailable');results=await r.json();if(!Array.isArray(results))throw Error('Unexpected search response');cache[q]=results;if(Object.keys(cache).length>30)delete cache[Object.keys(cache)[0]];save('signalscope.geocodes',cache);}
 $('location-results').replaceChildren();for(const item of results){const latitude=Number(item.lat),longitude=Number(item.lon);if(!safeStation({latitude,longitude}))continue;const b=el('button',item.display_name,'result-button');b.type='button';b.onclick=()=>{applyCoords({latitude,longitude,name:item.display_name});$('location-results').replaceChildren();};$('location-results').append(b);}txt('station-error',results.length?'':'No locations found. Try manual coordinates or a grid.');}catch{txt('station-error','Location search failed. Manual coordinates and grid entry still work.');}finally{geocodeBusy=false;$('location-search').disabled=false;}};
const tabIds=['home','log','pinboard','bands','activity','guide','about'];
const pageNames={home:'Rooftop',log:'Live signals',pinboard:'Contacts',bands:'Bands',activity:'Activity',guide:'Field guide',about:'About'};
let currentView='home';
function switchTab(id){
 if(!tabIds.includes(id))id='home';if(id==='home')window.showRooftopCorner?.(0);currentView=id;document.body.dataset.view=id;
 const index=tabIds.indexOf(id);txt('view-title',`${String(index+1).padStart(2,'0')} / ${pageNames[id]}`);txt('prev-label',pageNames[tabIds[(index+tabIds.length-1)%tabIds.length]]);txt('next-label',pageNames[tabIds[(index+1)%tabIds.length]]);
 $('signal-view-switch').hidden=id!=='log';$('signal-filter-panel').hidden=id!=='log';$('conditions').hidden=id!=='log';$('observation-bar').hidden=id==='home';
 document.querySelectorAll('.tab-btn').forEach(b=>{const active=b.dataset.tab===id;b.classList.toggle('active',active);b.setAttribute('aria-selected',String(active));b.setAttribute('tabindex',active?'0':'-1');});
 tabIds.forEach(tab=>{$('tab-'+tab).hidden=tab!==id;});$('main').dataset.view=id;$('map-panel').hidden=id!=='log';document.querySelector('.city-hero').hidden=true;$('main').scrollTop=0;$('tab-'+id).scrollTop=0;
 if(window.history?.replaceState)window.history.replaceState(null,'','#'+id);
 setTimeout(()=>{map?.invalidateSize();chart?.resize?.();},0);
}
document.querySelectorAll('.tab-btn').forEach(btn=>{btn.addEventListener('click',()=>switchTab(btn.dataset.tab));btn.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const i=tabIds.indexOf(btn.dataset.tab),id=event.key==='Home'?'home':event.key==='End'?tabIds.at(-1):tabIds[(i+(event.key==='ArrowRight'?1:-1)+tabIds.length)%tabIds.length];switchTab(id);$('nav-'+id).focus();});});
document.querySelector('.brand').addEventListener('click',event=>{event.preventDefault();switchTab('home');});
const turnPage=direction=>switchTab(tabIds[(tabIds.indexOf(currentView)+direction+tabIds.length)%tabIds.length]);
document.querySelectorAll('[data-about-tab]').forEach(button=>button.onclick=()=>switchTab(button.dataset.aboutTab));
document.querySelectorAll('[data-about-action]').forEach(button=>button.onclick=()=>{
 const action=button.dataset.aboutAction;
 if(action==='station')$('station-open').click();
 else if(action==='trip')$('trip-launch').click();
 else if(action==='replay'){switchTab('log');setTimeout(()=>{$('replay-controls').open=true;$('replay-controls').querySelector('summary').focus();},0);}
});
$('about-live').onclick=()=>switchTab('log');
$('view-prev').onclick=()=>turnPage(-1);$('view-next').onclick=()=>turnPage(1);$('home-enter').onclick=()=>{leaveReplayForLive();switchTab('log');};$('home-station').onclick=openStation;
$('roof-live').onclick=()=>{switchTab('log');window.setSignalLayout?.('map');};$('roof-contacts').onclick=()=>switchTab('pinboard');$('roof-notebook').onclick=()=>window.showRooftopCorner?.(2,true);
$('home-contacts').onclick=()=>switchTab('pinboard');$('home-guide').onclick=()=>switchTab('guide');$('home-bands').onclick=()=>switchTab('bands');$('home-activity').onclick=()=>switchTab('activity');
const updateRoofBand=()=>{const band=BANDS[Number($('roof-band').value)]||'20m';txt('roof-band-label',band);txt('roof-band-open',`Open ${band} ↗`);$('roof-band').setAttribute('aria-valuetext',band);};
$('roof-band').oninput=updateRoofBand;updateRoofBand();
$('roof-band-open').onclick=()=>{$('filter-band').value=BANDS[Number($('roof-band').value)]||'20m';heatSelection=null;render();switchTab('log');};
$('home-recent').onclick=()=>{leaveReplayForLive();const spot=latest.spots.filter(s=>age(s.spotTime)<=120).sort((a,b)=>Date.parse(b.spotTime)-Date.parse(a.spotTime))[0];$('reset').click();switchTab('log');if(spot)selectSpot({...spot,...geo(station,spot)});};
$('workspace-index').onclick=()=>$('index-dialog').showModal();$('index-close').onclick=()=>$('index-dialog').close();tabIds.forEach(id=>{$('index-'+id).onclick=()=>{$('index-dialog').close();switchTab(id);};});
document.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight'].includes(event.key)||event.altKey||event.ctrlKey||event.metaKey||$('station-dialog').open||$('contact-dialog').open||$('index-dialog').open||document.querySelector('dialog[open]')||event.target?.closest?.('input,textarea,select,button,[contenteditable],a'))return;event.preventDefault();const direction=event.key==='ArrowRight'?1:-1;if(currentView==='home'&&window.turnRooftopCorner)window.turnRooftopCorner(direction);else turnPage(direction);});
let motionPaused=matchMedia('(prefers-reduced-motion: reduce)').matches;
function updateMotion(){ $('tab-home').classList.toggle('motion-paused',motionPaused);$('motion-toggle').setAttribute('aria-pressed',String(motionPaused));txt('motion-toggle',motionPaused?'resume motion':'pause motion'); }
$('motion-toggle').onclick=()=>{motionPaused=!motionPaused;updateMotion();};updateMotion();
switchTab(window.location?.hash?.slice(1)||'home');
function tick(){txt('utc-clock',new Date().toISOString().slice(11,19)+' UTC');}tick();setInterval(tick,1000);initMap();updateStation();load();setInterval(load,60000);
