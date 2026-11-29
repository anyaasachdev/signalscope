// Real Wikimedia photography. Coordinate lookup stays independent of radio data.
const API='https://en.wikipedia.org/w/api.php';
const COMMONS='https://commons.wikimedia.org/w/api.php';
const troy={name:'Troy, New York',source:'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/43/TroyFromCongressStBridgeSmall.jpg/1280px-TroyFromCongressStBridgeSmall.jpg',credit:'Matt H. Wade · CC BY-SA 3.0 · cropped',url:'https://commons.wikimedia.org/wiki/File:TroyFromCongressStBridgeSmall.jpg'};
export function distance(a,b){const r=Math.PI/180,x=(b.lat-a.latitude)*r,y=(b.lon-a.longitude)*r;return 12742*Math.asin(Math.min(1,Math.sqrt(Math.sin(x/2)**2+Math.cos(a.latitude*r)*Math.cos(b.lat*r)*Math.sin(y/2)**2)));}
export function nearbyCities(pages,station){return Object.values(pages||{}).filter(p=>p.thumbnail?.source&&p.coordinates?.length&&/\b(city|town|village|municipality|settlement|borough)\b/i.test(p.terms?.description?.[0]||'')&&!/\b(map|flag|coat.of.arms|logo|seal)\b/i.test(p.pageimage||'')).sort((a,b)=>distance(station,a.coordinates[0])-distance(station,b.coordinates[0]));}
async function query(endpoint,params,signal){const url=new URL(endpoint);url.search=new URLSearchParams({action:'query',format:'json',origin:'*',...params});const response=await fetch(url,{signal});if(!response.ok)throw Error('Photo service unavailable');const data=await response.json();if(data.error)throw Error('Photo lookup failed');return data.query||{};}
const plain=s=>new DOMParser().parseFromString(s||'','text/html').body.textContent.trim();
let version=0,lastKey='',controller;
async function update(station){
 const key=`${station.latitude.toFixed(4)},${station.longitude.toFixed(4)}`;if(key===lastKey)return;lastKey=key;const token=++version;controller?.abort();controller=new AbortController();const requestController=controller,signal=requestController.signal;
 const image=document.getElementById('city-photo'),label=document.getElementById('photo-location'),credit=document.getElementById('photo-credit');
 const homeImage=document.getElementById('home-city-photo'),homeCredit=document.getElementById('home-photo-credit');
 image.hidden=true;const homeCaption=document.getElementById('home-photo-caption');if(homeCaption)homeCaption.textContent='Finding a local view…';if(homeImage)homeImage.hidden=true;if(homeCredit)homeCredit.hidden=true;credit.hidden=true;label.textContent='Finding your local horizon…';
 const show=photo=>new Promise(resolve=>{const preload=new Image();preload.onload=()=>{if(token===version){image.src=photo.source;image.alt=`View of ${photo.name}`;image.hidden=false;if(homeImage){homeImage.src=photo.source;homeImage.alt=`View of ${photo.name}`;homeImage.hidden=false;}if(homeCredit){homeCredit.textContent=photo.credit;homeCredit.href=photo.url;homeCredit.hidden=false;}const homeCaption=document.getElementById('home-photo-caption');if(homeCaption)homeCaption.textContent=photo.name;label.textContent=photo.name;credit.textContent=photo.credit;credit.href=photo.url;credit.hidden=false;}resolve();};preload.onerror=()=>{if(token===version){label.textContent='Local photo unavailable · your station is still set';if(homeCaption)homeCaption.textContent='Local photo unavailable';}resolve();};preload.src=photo.source;});
 if(distance(station,{lat:42.7298,lon:-73.6789})<10){await show(troy);return;}
 const timeout=setTimeout(()=>requestController.abort(),10000);
 try{
  let cached;try{cached=JSON.parse(localStorage.getItem('signalscope.city-photo')||'null');}catch{}
  if(cached?.key===key&&Date.now()-cached.savedAt<7*86400000){await show(cached.photo);return;}
  const data=await query(API,{generator:'geosearch',ggscoord:`${station.latitude}|${station.longitude}`,ggsradius:'10000',ggslimit:'100',prop:'pageimages|coordinates|pageterms',piprop:'thumbnail|name',pithumbsize:'1920',pilicense:'free',wbptterms:'description'},signal);
  const cities=nearbyCities(data.pages,station);
  for(const city of cities.slice(0,4)){
   const info=await query(COMMONS,{titles:`File:${city.pageimage}`,prop:'imageinfo',iiprop:'url|extmetadata'},signal);
   const file=Object.values(info.pages||{})[0]?.imageinfo?.[0],meta=file?.extmetadata;
   if(!meta||!/(CC BY|CC0|public domain)/i.test(meta.LicenseShortName?.value||''))continue;
   const photo={name:city.title,source:city.thumbnail.source,credit:`${plain(meta.Artist?.value)||'Wikimedia Commons'} · ${plain(meta.LicenseShortName.value)} · cropped`,url:file.descriptionurl};
   if(token!==version)return;
   try{localStorage.setItem('signalscope.city-photo',JSON.stringify({key,savedAt:Date.now(),photo}));}catch{}
   await show(photo);return;
  }
  if(token===version){label.textContent='No nearby city photo found · explore from your station below';if(homeCaption)homeCaption.textContent='No nearby photo available';}
 }catch{if(token===version){label.textContent='Local photo unavailable · your station is still set';if(homeCaption)homeCaption.textContent='Local photo unavailable';}}finally{clearTimeout(timeout);}
}
if(typeof window!=='undefined')window.updateStationPhoto=update;
