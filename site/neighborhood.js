import {artworkRect} from './interactions.js?v=flat-world-3';
// A route is also a place in the neighbourhood. The camera is decorative;
// normal ARIA tabs, hashes and keyboard navigation remain in app.js.
const CAMERAS={
 home:{x:0,y:0,zoom:1,label:'The neighbourhood'},
 log:{x:10,y:12,zoom:1.2,label:'The yellow radio house'},
 pinboard:{x:48,y:-12,zoom:1.6,label:'The coral contact house'},
 bands:{x:-25,y:-5,zoom:1.5,label:'The lavender band house'},
 activity:{x:16,y:-4,zoom:1.1,label:'The hilltop lookout'},
 guide:{x:7,y:25,zoom:1.4,label:'At the radio mast'},
 about:{x:-9,y:0,zoom:1,label:'Around the neighbourhood'},
};
export function neighborhoodCamera(view,corner='radio'){
 const place=view==='home'?(corner==='contacts'?'pinboard':corner==='notes'?'bands':'home'):view;
 return {...(CAMERAS[place]||CAMERAS.home)};
}
// Each route visits a different illustration in the expanded world.
const STOPS={
 home:{key:'home',label:'Home',x:0,y:0,radio:50},
 log:{key:'log',label:'Radio station',x:0,y:0,radio:24},
 pinboard:{key:'pinboard',label:'Post office',x:50,y:0,radio:34},
 bands:{key:'bands',label:'Aerial garden',x:100,y:0,radio:48},
 activity:{key:'activity',label:'Hilltop lookout',x:0,y:100,radio:23},
 guide:{key:'guide',label:'Little library',x:50,y:100,radio:39},
 about:{key:'about',label:'Village common',x:100,y:100,radio:52},
};
export function neighborhoodPlace(view,corner='radio'){
 const key=view==='home'?(corner==='contacts'?'pinboard':corner==='notes'?'guide':'home'):view;
 return {...(STOPS[key]||STOPS.home)};
}
export function neighborhoodDirection(from,to){
 const keys=Object.keys(STOPS),a=keys.indexOf(from),b=keys.indexOf(to);
 if(a<0||b<0||a===b)return 0;
 const forward=(b-a+keys.length)%keys.length;
 return forward<=keys.length/2?1:-1;
}
if(typeof document!=='undefined'){
 const atlas=document.getElementById('neighborhood-atlas');
 const world=document.getElementById('neighborhood-world');
 const stop=document.getElementById('neighborhood-stop');
 const radio=document.getElementById('trip-launch'),image=radio.querySelector('img');
 const home=document.getElementById('tab-home');
 const reduced=matchMedia('(prefers-reduced-motion:reduce)');
 const layers=[0,1].map(()=>{const layer=document.createElement('div');layer.className='atlas-layer';atlas.append(layer);return layer;});
 let lastKey=null,entered=false,landingTimer,travel=null,activeLayer=0,scenery=[];
 const moving=()=>!reduced.matches&&!home.classList.contains('motion-paused')&&!document.hidden;
 function cancelTravel(){travel?.cancel();travel=null;}
 function arrive(previous){
  cancelTravel();radio.classList.remove('radio-travelling');
  if(!moving()||!image.animate)return;
  const next=image.getBoundingClientRect(),dx=previous.left-next.left,dy=previous.top-next.top;
  if(Math.abs(dx)+Math.abs(dy)<1)return;
  travel=image.animate([{transform:`translate(${dx}px,${dy}px)`},{transform:'translate(0,0)'}],{duration:950,easing:'cubic-bezier(.22,.7,.2,1)'});
  travel.onfinish=()=>{travel=null;};
 }
 function cancelScenery(){scenery.forEach(animation=>animation.cancel());scenery=[];}
 let currentPlace=null;
 function reveal(place,first,direction){
  cancelScenery();
  const old=layers[activeLayer],next=layers[1-activeLayer];
  const target=`${place.x}% ${place.y}%`;
  next.style.backgroundPosition=target;
  next.classList.add('visible');old.classList.remove('visible');activeLayer=1-activeLayer;
  const previous=currentPlace;currentPlace=place;
  if(first||!previous||!moving()||!next.animate)return;
  const timing={duration:1100,easing:'cubic-bezier(.25,.75,.25,1)'};
  if(previous.y===place.y){
   // Neighbouring houses share one continuous illustrated hillside.
   scenery.push(next.animate([
    {backgroundPosition:`${previous.x}% ${previous.y}%`},
    {backgroundPosition:target}
   ],timing));
  }else{
   // Do not pan across the atlas's row boundary: that exposes its sheet layout.
   const offset=(direction||1)*28;
   scenery.push(next.animate([{transform:`translateX(${offset}px)`,opacity:0},{transform:'translateX(0)',opacity:1}],timing));
   scenery.push(old.animate([{transform:'translateX(0)',opacity:1},{transform:`translateX(${-offset}px)`,opacity:0}],timing));
  }
 }
 const frame=document.querySelector('#corner-radio .cover-art-frame');
 function extendEdges(){
  const rect=artworkRect(frame.clientWidth,frame.clientHeight,1536,1024);
  world.style.setProperty('--home-edge-width',`${rect.left+1}px`);
  world.style.setProperty('--home-fit-height',`${rect.height}px`);
  world.style.setProperty('--home-edge-stretch',String(Math.max(1,rect.left+1)));
 }
 new ResizeObserver(extendEdges).observe(frame);extendEdges();
 function visit(){
  const place=neighborhoodPlace(document.body.dataset.view,document.body.dataset.corner);
  if(place.key===lastKey)return;
  const first=lastKey===null,previous=image.getBoundingClientRect(),direction=neighborhoodDirection(lastKey,place.key);
  lastKey=place.key;world.dataset.place=place.label;
  document.body.dataset.destination=place.key;
  document.documentElement.style.setProperty('--atlas-x',`${place.x}%`);
  document.documentElement.style.setProperty('--atlas-y',`${place.y}%`);
  stop.style.setProperty('--radio-stop',`${place.radio}%`);
  document.getElementById('neighborhood-place-label').textContent=place.label;
  stop.hidden=place.key==='home';
  if(place.key==='home'){
   cancelScenery();currentPlace=null;
   document.body.append(radio);
   if(!entered){
    entered=true;radio.classList.add('parachuting');
    landingTimer=setTimeout(()=>radio.classList.remove('parachuting'),2400);
   }else if(!first)arrive(previous);
  }else{
   clearTimeout(landingTimer);radio.classList.remove('parachuting');
   stop.append(radio);reveal(place,first,direction);
   if(!first)arrive(previous);
  }
  atlas.dataset.place=place.key;
 }
 new MutationObserver(visit).observe(document.body,{attributes:true,attributeFilter:['data-view','data-corner']});
 new MutationObserver(()=>{if(!moving()){cancelTravel();cancelScenery();}}).observe(home,{attributes:true,attributeFilter:['class']});
 reduced.addEventListener('change',()=>{if(!moving()){cancelTravel();cancelScenery();}});
 document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelTravel();cancelScenery();}});
 visit();
}

if(typeof document!=='undefined'){
 const filters=document.getElementById('signal-filter-panel');
 const compact=matchMedia('(max-width:650px)');
 const sortLabel=document.getElementById('sort').closest('label'),sortHome=sortLabel.parentElement;
 const resizeFilters=()=>{filters.open=!compact.matches;window.setSignalLayout?.(compact.matches?'list':'split');if(compact.matches)document.querySelector('.log-filters').insertBefore(sortLabel,document.getElementById('reset'));else sortHome.append(sortLabel);};
 compact.addEventListener('change',resizeFilters);resizeFilters();
}
