export const BANDS=['160m','80m','60m','40m','30m','20m','17m','15m','12m','10m','6m','2m'];
export const COLORS=['#756593','#60778d','#8f6a8c','#3b8177','#54874d','#9b7028','#9b6070','#b1613f','#7e812b','#3b7995','#3c8573','#6c7579'];
export const BUCKETS=['0–500 km','500–1,500 km','1,500–3,000 km','3,000–6,000 km','6,000+ km'];
export const DEFAULT={name:'Troy, New York',latitude:42.7298,longitude:-73.6789,callsign:''};
const rad=x=>x*Math.PI/180;
export function geo(station,spot){
 if(!safeStation(spot))return {distance:null,bearing:null,direction:'N/A',bucket:null};
 const p1=rad(station.latitude),p2=rad(spot.latitude),dl=rad(spot.longitude-station.longitude),dp=p2-p1;
 const a=Math.sin(dp/2)**2+Math.cos(p1)*Math.cos(p2)*Math.sin(dl/2)**2;
 const distance=6371.0088*2*Math.asin(Math.min(1,Math.sqrt(a)));
 const bearing=(Math.atan2(Math.sin(dl)*Math.cos(p2),Math.cos(p1)*Math.sin(p2)-Math.sin(p1)*Math.cos(p2)*Math.cos(dl))*180/Math.PI+360)%360;
 return {distance,bearing,direction:['N','NE','E','SE','S','SW','W','NW'][Math.floor((bearing+22.5)/45)%8],bucket:[500,1500,3000,6000].findIndex(x=>distance<x)===-1?4:[500,1500,3000,6000].findIndex(x=>distance<x)};
}
export function gridToCoords(grid){
 const g=grid.trim().toUpperCase();if(!/^[A-R]{2}[0-9]{2}([A-X]{2})?$/.test(g))throw Error('Enter a 4- or 6-character grid, such as FN32 or FN32dr.');
 let longitude=(g.charCodeAt(0)-65)*20-180+Number(g[2])*2,latitude=(g.charCodeAt(1)-65)*10-90+Number(g[3]);
 if(g.length===6){longitude+=(g.charCodeAt(4)-65)*2/24+1/24;latitude+=(g.charCodeAt(5)-65)/24+1/48;}else {longitude+=1;latitude+=.5;}
 return {latitude,longitude};
}
export function coordsToGrid(lat,lon){
 let x=Math.min(359.999999,Math.max(0,lon+180)),y=Math.min(179.999999,Math.max(0,lat+90));
 const a=String.fromCharCode(65+Math.floor(x/20),65+Math.floor(y/10));x%=20;y%=10;
 return a+Math.floor(x/2)+Math.floor(y)+String.fromCharCode(97+Math.floor((x%2)*12),97+Math.floor((y%1)*24));
}
export function status(source,now=Date.now()){
 if(!source?.last_success)return 'Unavailable';const stamp=Date.parse(source.last_success);if(!Number.isFinite(stamp))return 'Unavailable';const age=(now-stamp)/60000;
 return source.status!=='ok'||age>30||age < -5?'Stale':age>15?'Delayed':'Fresh';
}
export function segmentLine(station,spot){
 const lon=station.longitude+((spot.longitude-station.longitude+540)%360-180);
 return [[station.latitude,station.longitude],[spot.latitude,lon]];
}
export function probability(model,band,bucket,flux,kp,now=new Date()){
 const hour=now.getUTCHours()+now.getUTCMinutes()/60;
 const values={hour_sin:Math.sin(hour*Math.PI/12),hour_cos:Math.cos(hour*Math.PI/12),flux:flux/100,kp:kp/9};
 BANDS.forEach(b=>values['band_'+b]=Number(b===band));for(let i=0;i<5;i++)values['bucket_'+i]=Number(i===bucket);
 const z=model.intercept+model.feature_order.reduce((sum,k,i)=>sum+model.coefficients[i]*(values[k]||0),0);return 1/(1+Math.exp(-z));
}
export function safeStation(s){return s&&Number.isFinite(s.latitude)&&Number.isFinite(s.longitude)&&Math.abs(s.latitude)<=90&&Math.abs(s.longitude)<=180;}
export function destination(station,km,bearing=0){
 const p=rad(station.latitude),l=rad(station.longitude),a=rad(bearing),d=km/6371.0088;
 const latitude=Math.asin(Math.sin(p)*Math.cos(d)+Math.cos(p)*Math.sin(d)*Math.cos(a));
 const longitude=l+Math.atan2(Math.sin(a)*Math.sin(d)*Math.cos(p),Math.cos(d)-Math.sin(p)*Math.sin(latitude));
 return [latitude*180/Math.PI,((longitude*180/Math.PI+540)%360)-180];
}

// Validate complete payloads before replacing the last-good in-memory dataset.
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const finite=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
const validTime=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
function parseSpots(rows){
 if(!Array.isArray(rows))throw Error('Invalid spot array');
 const spots=rows.filter(s=>record(s)&&validTime(s.spotTime)&&typeof s.activator==='string'&&finite(s.frequency)>0).map(s=>({...s,spotId:String(s.spotId??`${s.activator}:${s.spotTime}:${s.frequency}`),name:typeof s.name==='string'?s.name:'Unnamed park',reference:typeof s.reference==='string'?s.reference:'',band:BANDS.includes(s.band)?s.band:'Other',mode:typeof s.mode==='string'?s.mode:'Unknown',source:typeof s.source==='string'?s.source:'Unknown',snr_db:finite(s.snr_db),latitude:safeStation(s)?s.latitude:null,longitude:safeStation(s)?s.longitude:null}));
 if(rows.length&&!spots.length)throw Error('No valid spot records');
 return [...new Map(spots.map(s=>[s.spotId,s])).values()];
}
export function parseLatest(value){
 if(!record(value)||!record(value.sources))throw Error('Invalid latest dataset');
 const sources={};for(const key of ['pota','solar_flux','kp']){const s=value.sources[key];if(record(s))sources[key]={...s,last_success:validTime(s.last_success)?s.last_success:null,observed_at:validTime(s.observed_at)?s.observed_at:null};}
 return {...value,spots:parseSpots(value.spots),solar_flux:finite(value.solar_flux),kp:finite(value.kp),sources};
}
export function parseHistory(value){
 if(!record(value)||!Array.isArray(value.windows)||!Array.isArray(value.coverage))throw Error('Invalid history dataset');
 return {...value,spots:parseSpots(value.spots),windows:value.windows.filter(w=>record(w)&&validTime(w.time)),coverage:value.coverage.filter(c=>record(c)&&validTime(c.time)),first_observation:validTime(value.first_observation)?value.first_observation:null};
}
export function parseModel(value){
 if(!record(value)||!['ready','collecting'].includes(value.status))throw Error('Invalid model dataset');
 if(value.status!=='ready')return value;
 const expected=[...BANDS.map(b=>'band_'+b),...Array.from({length:5},(_,i)=>'bucket_'+i),'hour_sin','hour_cos','flux','kp'];
 if(!Array.isArray(value.feature_order)||JSON.stringify(value.feature_order)!==JSON.stringify(expected)||!Array.isArray(value.coefficients)||value.coefficients.length!==expected.length||value.coefficients.some(x=>finite(x)===null)||finite(value.intercept)===null||!safeStation(value.reference_station)||!validTime(value.trained_at)||!Number.isInteger(value.test_samples)||value.test_samples<1)throw Error('Invalid model coefficients or metadata');
 for(const metrics of [value.metrics,value.baseline_metrics])if(!record(metrics)||['accuracy','brier_score','precision','recall'].some(k=>finite(metrics[k])===null||metrics[k]<0||metrics[k]>1))throw Error('Invalid model evaluation');
 return value;
}
