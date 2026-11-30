// A DOM/Leaflet/Chart contract harness, not a browser or visual-layout test.
// It executes the production app unchanged and drives its user-facing handlers.
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
const scene=fs.readFileSync(new URL('../../site/zine-scene.js',import.meta.url),'utf8').replace(/export /g,'');
const board=fs.readFileSync(new URL('../../site/contact-board.js',import.meta.url),'utf8').replace(/export /g,'');
const html=fs.readFileSync(new URL('../../site/index.html',import.meta.url),'utf8');
const core=fs.readFileSync(new URL('../../site/core.js',import.meta.url),'utf8').replace(/export /g,'');
const app=fs.readFileSync(new URL('../../site/app.js',import.meta.url),'utf8').split('\n').slice(1).join('\n');
class Element{
 constructor(tag='div',text=''){this.tagName=tag.toUpperCase();this._text=text;this.children=[];this.value='';this.hidden=false;this.disabled=false;this.checked=false;this.dataset={};this.listeners={};this.attributes={};this.style={setProperty(){}};this.classes=new Set();this.classList={toggle:(name,value)=>{if(value??!this.classes.has(name))this.classes.add(name);else this.classes.delete(name);}};}
 get scrollTop(){return this._scrollTop||0;}
 set scrollTop(value){if(!this.hidden)this._scrollTop=Math.max(0,Number(value)||0);}
 get textContent(){return this._text+this.children.map(c=>typeof c==='string'?c:c.textContent).join('');}
 set textContent(value){this._text=String(value);this.children=[];}
 append(...nodes){for(const node of nodes){this.children.push(node);if(node&&typeof node==='object')node.parentElement=this;}if(this.tagName==='SELECT'&&this.children.length===nodes.length)this.value=this.children[0]?.value||'';}
 replaceChildren(...nodes){this._text='';this.children=[];this.append(...nodes);}
 get options(){return this.children;}
 get selectedOptions(){return this.children.filter(c=>String(c.value)===String(this.value));}
 remove(index){this.children.splice(index,1);}
 setAttribute(name,value){this.attributes[name]=String(value);}
 getAttribute(name){return this.attributes[name];}
 addEventListener(type,handler){(this.listeners[type]??=[]).push(handler);}
 async event(type,details={}){const event={target:this,preventDefault(){},stopPropagation(){},key:undefined,...details};if(this['on'+type])await this['on'+type](event);for(const handler of this.listeners[type]||[])await handler(event);}
 click(){return this.event('click');}
 showModal(){this.open=true;}
 close(){this.open=false;}
 focus(){}
 scrollIntoView(){}
}
function attributes(raw){return Object.fromEntries([...raw.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(m=>[m[1],m[2]??'']));}
function createDocument(){const elements=new Map();for(const m of html.matchAll(/<([a-z][a-z0-9]*)\b([^>]*\bid="[^"]+"[^>]*)>/g)){const a=attributes(m[2]),n=new Element(m[1]);n.id=a.id;n.dataset.tab=a['data-tab'];n.value=a.value||'';n.hidden='hidden' in a;n.checked='checked' in a;elements.set(n.id,n);}
 for(const m of html.matchAll(/<select\b([^>]*\bid="[^"]+"[^>]*)>([\s\S]*?)<\/select>/g)){const n=elements.get(attributes(m[1]).id);for(const o of m[2].matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/g)){const a=attributes(o[1]),node=new Element('option',o[2]);node.value=a.value??o[2];node.disabled='disabled' in a;n.append(node);if('selected' in a)n.value=node.value;}}
 const rings=[500,1500,3000,6000].map((d,i)=>Object.assign(new Element('input'),{value:String(d),checked:i<2}));const panel=elements.get('map-panel'),hero=new Element(),brand=new Element();
 return {elements,rings,body:new Element('body'),getElementById:id=>elements.get(id),createElement:tag=>new Element(tag),createTextNode:text=>new Element('#text',text),querySelector:selector=>selector==='.map-panel'?panel:selector==='.city-hero'?hero:selector==='.brand'?brand:null,querySelectorAll:selector=>selector==='.tab-btn'?[...elements.values()].filter(n=>n.dataset.tab):selector==='.ring'?rings:selector==='.ring:checked'?rings.filter(n=>n.checked):selector==='#activation-list tr'?elements.get('activation-list').children:[],addEventListener(){}};
}
function leaflet(deferClusters=false){const maps=[],groups=[],lines=[],circles=[],callbacks=[];function layer(coords,options={}){return {coords,options,events:{},addTo(group){group.addLayer?.(this);return this;},bindPopup(popup){this.popup=popup;return this;},on(name,fn){this.events[name]=fn;return this;},setLatLng(coords){this.coords=coords;return this;},getLatLng(){return this.coords;},setRadius(radius){this.options.radius=radius;},openPopup(){if(this.removed)throw Error('Popup opened after marker removal');this.open=true;}};}
 const group=()=>{const value={layers:[],addTo(){return this;},addLayer(layer){layer.removed=false;this.layers.push(layer);},clearLayers(){this.layers.forEach(layer=>layer.removed=true);this.layers=[];},zoomToShowLayer(marker,fn){if(deferClusters)callbacks.push(fn);else fn();}};groups.push(value);return value;};
 return {maps,groups,lines,circles,callbacks,map(){const m={events:{},setView(coords,zoom){this.center=coords;this.zoom=zoom;return this;},panTo(coords){this.center=coords;},on(name,fn){this.events[name]=fn;return this;},getContainer(){return {style:{}};},removeLayer(){},invalidateSize(){}};maps.push(m);return m;},tileLayer:()=>layer(),markerClusterGroup:group,layerGroup:group,marker:layer,circleMarker:layer,circle(coords,options){const v=layer(coords,options);circles.push(v);return v;},divIcon:x=>x,polyline(coords,options){const v=layer(coords,options);lines.push(v);return v;}};
}
export async function harness({datasets,storage=new Map(),fail=[],noLibraries=false,geolocation='success',deferClusters=false}={}){
 const document=createDocument(),L=leaflet(deferClusters),requests=[],charts=[];let timers=new Map(),timerId=0;
 class Chart{constructor(canvas,config){this.data=config.data;this.options=config.options;charts.push(this);}update(){}}
 const localStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)};
 const context=vm.createContext({crypto:webcrypto,Blob,document,window:noLibraries?{}:{L,Chart},L,Chart,URL,URLSearchParams,Date,console,localStorage,navigator:{geolocation:{getCurrentPosition(ok,error){if(geolocation==='success')ok({coords:{latitude:51.5,longitude:-.1}});else error({code:1});}}},matchMedia:()=>({matches:true}),setInterval(){},setTimeout(fn){timers.set(++timerId,fn);return timerId;},clearTimeout(id){timers.delete(id);},fetch:async url=>{requests.push(String(url));const name=String(url).match(/data\/(\w+)\.json/)?.[1];if(fail.includes(name))throw Error('simulated network failure');return {ok:true,json:async()=>structuredClone(name?datasets[name]:[{lat:'51.5',lon:'-.1',display_name:'London'}])};}});
 vm.runInContext(scene,context,{filename:'zine-scene.js'});
 vm.runInContext(board,context,{filename:'contact-board.js'});
 vm.runInContext(core+'\n'+app,context,{filename:'production-app.js'});await new Promise(setImmediate);
 return {document,L,charts,requests,storage,context,element:id=>document.getElementById(id),flush:async()=>{const pending=[...timers.values()];timers.clear();for(const fn of pending)fn();await new Promise(setImmediate);},reload:async()=>{await vm.runInContext('load()',context);}};
}
export function fixture(){const now=Date.now(),stamp=offset=>new Date(now-offset*60000).toISOString(),spot=(id,minutes,band,lat,lon,mode='CW')=>({spotId:id,activator:'TEST'+id,reference:'US-'+id,name:'Fixture park '+id,frequency:band==='20m'?14061:7074,band,mode,latitude:lat,longitude:lon,spotTime:stamp(minutes),source:'RBN',snr_db:-10});
 const recent=[spot('1',5,'20m',43,-74),spot('2',8,'40m',35,-120,'FT8'),spot('3',10,'20m',null,null)];const old=spot('4',1500,'20m',44,-74);const coverage=[0,10,20,30,40,50,60,70,80,90,100,110,1500].map(n=>({time:stamp(n),flux:150,kp:2}));const end=Math.floor(now/1800000)*1800000;
 return {latest:{collected_at:stamp(0),solar_flux:150,kp:2,sources:Object.fromEntries(['pota','solar_flux','kp'].map(k=>[k,{status:'ok',last_success:stamp(0),observed_at:stamp(0)}])),spots:recent},history:{spots:[...recent,old],coverage,windows:[{time:new Date(end).toISOString(),observed:true}],first_observation:stamp(9*1440)},model:{status:'collecting',reason:'Test fixture has insufficient training history.'}};
}
