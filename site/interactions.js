// The magnetic spring is adapted from Hamza Al-Bulushi's MIT Magnetic Button.
// See licenses/vitrine-magnetic.txt. Paper tilt follows the 21st.dev Tilt Card
// interaction pattern; the DOM implementation below is specific to SignalScope.
export function pointerOffset(x,y,rect,limit=5){
 const clamp=n=>Math.max(-1,Math.min(1,n));
 return {x:clamp((x-rect.left)/Math.max(1,rect.width)*2-1)*limit,y:clamp((y-rect.top)/Math.max(1,rect.height)*2-1)*limit};
}
// Match object-fit:contain so window links stay on the ink at every screen size.
export function artworkRect(width,height,imageWidth,imageHeight,fit='contain'){
 if(![width,height,imageWidth,imageHeight].every(n=>Number.isFinite(n)&&n>0))return {left:0,top:0,width:0,height:0};
 const scale=(fit==='cover'?Math.max:Math.min)(width/imageWidth,height/imageHeight),w=imageWidth*scale,h=imageHeight*scale;
 return {left:(width-w)/2,top:height-h,width:w,height:h};
}
if(typeof document!=='undefined'){
 const reduced=matchMedia('(prefers-reduced-motion: reduce)'),fine=matchMedia('(hover: hover) and (pointer: fine)');
 const home=document.getElementById('tab-home');
 const illustration=document.getElementById('roof-illustration'),windows=document.querySelector('.roof-windows'),frame=document.querySelector('.cover-art-frame');
 function placeWindows(){
  const rect=artworkRect(frame.clientWidth,frame.clientHeight,illustration.naturalWidth,illustration.naturalHeight,getComputedStyle(illustration).objectFit);
  for(const [key,value] of Object.entries(rect))windows.style[key]=`${value}px`;
 }
 new ResizeObserver(placeWindows).observe(frame);illustration.addEventListener('load',placeWindows);placeWindows();

 const motion=()=>!reduced.matches&&!home.classList.contains('motion-paused')&&!document.hidden;
 const resets=new Set();
 document.querySelectorAll('[data-magnetic]').forEach(button=>{
  const s={x:0,y:0,vx:0,vy:0,tx:0,ty:0,raf:0};let rect;
  const reset=()=>{cancelAnimationFrame(s.raf);Object.assign(s,{x:0,y:0,vx:0,vy:0,tx:0,ty:0,raf:0});button.style.setProperty('--mx','0px');button.style.setProperty('--my','0px');};resets.add(reset);
  const tick=()=>{
   s.raf=0;if(!motion()||button.disabled){reset();return;}
   s.vx=(s.vx+(s.tx-s.x)*.16)*.74;s.vy=(s.vy+(s.ty-s.y)*.16)*.74;s.x+=s.vx;s.y+=s.vy;
   button.style.setProperty('--mx',`${s.x.toFixed(2)}px`);button.style.setProperty('--my',`${s.y.toFixed(2)}px`);
   if(Math.abs(s.tx-s.x)+Math.abs(s.ty-s.y)+Math.abs(s.vx)+Math.abs(s.vy)>.05)s.raf=requestAnimationFrame(tick);
  };
  const wake=()=>{if(!s.raf)s.raf=requestAnimationFrame(tick);};
  button.addEventListener('pointerenter',()=>{rect=button.getBoundingClientRect();});
  button.addEventListener('pointermove',e=>{if(!fine.matches||!motion()||button.disabled)return;rect||=button.getBoundingClientRect();const p=pointerOffset(e.clientX,e.clientY,rect,Number(button.dataset.magnetic)||5);s.tx=p.x;s.ty=p.y;wake();},{passive:true});
  button.addEventListener('pointerleave',()=>{rect=null;s.tx=0;s.ty=0;wake();});
  button.addEventListener('pointercancel',reset);button.addEventListener('blur',reset);
 });
 const tilted=new WeakSet();let activeTiltReset=null;
 const resetMotion=()=>{for(const reset of resets)reset();activeTiltReset?.();activeTiltReset=null;};
 function attachTilt(){
  document.querySelectorAll('[data-tilt],.contact-card').forEach(card=>{
   if(tilted.has(card))return;tilted.add(card);card.classList.add('paper-tilt');let rect;
   const reset=()=>{rect=null;card.style.setProperty('--tilt-x','0deg');card.style.setProperty('--tilt-y','0deg');if(activeTiltReset===reset)activeTiltReset=null;};
   card.addEventListener('pointerenter',()=>{activeTiltReset?.();activeTiltReset=reset;rect=card.getBoundingClientRect();});
   card.addEventListener('pointermove',e=>{if(!fine.matches||!motion())return;const p=pointerOffset(e.clientX,e.clientY,rect||card.getBoundingClientRect(),Number(card.dataset.tilt)||3);card.style.setProperty('--tilt-x',`${-p.y}deg`);card.style.setProperty('--tilt-y',`${p.x}deg`);},{passive:true});
   card.addEventListener('pointerleave',reset);card.addEventListener('pointercancel',reset);card.addEventListener('blur',reset);
  });
 }
 attachTilt();
 // Cards are replaced when saved; a WeakSet avoids duplicating their handlers.
 new MutationObserver(attachTilt).observe(document.getElementById('contact-board'),{childList:true});
 const rail=document.querySelector('.tab-rail');
 function underline(){const active=rail.querySelector('[aria-selected="true"]');if(!active)return;const a=active.getBoundingClientRect(),r=rail.getBoundingClientRect();rail.style.setProperty('--active-left',`${a.left-r.left}px`);rail.style.setProperty('--active-width',`${a.width}px`);rail.classList.add('has-moving-ink');}
 function changedView(){
  underline();resetMotion();
  const view=document.body.dataset.view,pane=document.getElementById('tab-'+view);
  if(view!=='home'&&motion()&&pane?.animate)pane.animate([{transform:'translateY(3px)'},{transform:'translateY(0)'}],{duration:170,easing:'ease-out'});
 }
 new MutationObserver(changedView).observe(document.body,{attributes:true,attributeFilter:['data-view']});
 new MutationObserver(()=>{if(!motion())resetMotion();}).observe(home,{attributes:true,attributeFilter:['class']});
 window.addEventListener('resize',underline,{passive:true});document.addEventListener('visibilitychange',()=>{if(document.hidden)resetMotion();});
 reduced.addEventListener('change',resetMotion);
 underline();
}
