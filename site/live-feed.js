import {parseLatest} from './core.js';
const SOURCES={pota:'https://api.pota.app/spot/activator',solar_flux:'https://services.swpc.noaa.gov/json/f107_cm_flux.json',kp:'https://services.swpc.noaa.gov/json/planetary_k_index_1m.json'};
const RANGES=[['160m',1800,2000],['80m',3500,4000],['60m',5330,5410],['40m',7000,7300],['30m',10100,10150],['20m',14000,14350],['17m',18068,18168],['15m',21000,21450],['12m',24890,24990],['10m',28000,29700],['6m',50000,54000],['2m',144000,148000]];
const utcStamp=v=>typeof v==='string'&&!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(v)?v+'Z':v;
const numeric=v=>v===null||v===undefined||v===''||typeof v==='boolean'?null:Number.isFinite(Number(v))?Number(v):null;
const validSpot=(r,now)=>Boolean(r&&r.activator&&!r.invalid&&numeric(r.frequency)>0&&Number.isFinite(Date.parse(utcStamp(r.spotTime)))&&Date.parse(utcStamp(r.spotTime))<=now+300000);
export function normalizeSpots(rows,now=Date.now()){
 if(!Array.isArray(rows))throw Error('Unexpected POTA response');
 const spots=rows.filter(r=>validSpot(r,now)).map(r=>{
  const frequency=numeric(r.frequency),lat=numeric(r.latitude),lon=numeric(r.longitude),hasCoords=lat!==null&&lon!==null&&Math.abs(lat)<=90&&Math.abs(lon)<=180;
  const spotTime=new Date(utcStamp(r.spotTime)).toISOString(),snr=String(r.comments||'').match(/([+-]?\d+(?:\.\d+)?)\s*dB\b/i);
  return {spotId:String(r.spotId||`${r.activator}:${r.reference}:${frequency}:${spotTime}`),activator:String(r.activator),reference:String(r.reference||''),name:String(r.name||r.parkName||'Unnamed park'),frequency,band:RANGES.find(([,lo,hi])=>frequency>=lo&&frequency<=hi)?.[0]||'Other',mode:String(r.mode||'Unknown'),latitude:hasCoords?lat:null,longitude:hasCoords?lon:null,spotTime,source:String(r.source||'POTA'),snr_db:snr?Number(snr[1]):null};
 });
 if(rows.length&&!spots.length)throw Error('No valid POTA records');return [...new Map(spots.map(s=>[s.spotId,s])).values()];
}
export function solarReading(rows,key,now=Date.now()){
 if(!Array.isArray(rows))throw Error('Unexpected NOAA response');
 const readings=rows.filter(r=>r&&numeric(r[key])!==null&&Number.isFinite(Date.parse(utcStamp(r.time_tag)))&&Date.parse(utcStamp(r.time_tag))<=now+300000&&(key==='flux'?numeric(r[key])>0&&numeric(r[key])<1000:numeric(r[key])>=0&&numeric(r[key])<=9)).sort((a,b)=>Date.parse(utcStamp(b.time_tag))-Date.parse(utcStamp(a.time_tag)));
 const row=readings[0];if(!row||now-Date.parse(utcStamp(row.time_tag))>(key==='flux'?72:3)*3600000)throw Error('No recent NOAA reading');return {value:numeric(row[key]),observed_at:new Date(utcStamp(row.time_tag)).toISOString()};
}
export async function fetchRadioSnapshot(previous,{fetcher=fetch,now=Date.now()}={}){
 const next={...previous,sources:{...previous.sources}},errors=[];
 await Promise.all(Object.entries(SOURCES).map(async([source,url])=>{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  try{const response=await fetcher(url,{cache:'no-store',signal:controller.signal});if(!response.ok)throw Error(`HTTP ${response.status}`);const rows=await response.json();const stamp=new Date(now).toISOString();let observed_at=stamp,metadata={};
   if(source==='pota'){next.spots=normalizeSpots(rows,now);const validCount=rows.filter(r=>validSpot(r,now)).length;metadata={received_count:rows.length,accepted_count:next.spots.length,rejected_count:rows.length-validCount,duplicate_count:validCount-next.spots.length};}
   else{const reading=solarReading(rows,source==='kp'?'kp_index':'flux',now);next[source]=reading.value;observed_at=reading.observed_at;}
   next.sources[source]={status:'ok',last_success:stamp,observed_at,url,...metadata};
  }catch(error){next.sources[source]={...previous.sources?.[source],status:'error',last_attempt:new Date(now).toISOString(),error:error.message};errors.push(source==='pota'?'Live POTA refresh failed; showing saved observations.':`Live NOAA ${source==='kp'?'Kp':'flux'} refresh failed.`);}
  finally{clearTimeout(timer);}
 }));
 next.collected_at=new Date(now).toISOString();return {latest:parseLatest(next),errors};
}
if(typeof window!=='undefined')window.fetchRadioSnapshot=fetchRadioSnapshot;
