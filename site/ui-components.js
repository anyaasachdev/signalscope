// Native-DOM adaptations of the 21st.dev accordion and dialog interaction patterns.
// References and original magnetic-spring licensing are recorded in README.md.
if(typeof document!=='undefined'){
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 document.querySelectorAll('details.about-note,details.guide-card').forEach(details=>{
  const summary=details.querySelector(':scope>summary');if(!summary)return;
  let body=details.querySelector(':scope>.accordion-body');
  if(!body){body=document.createElement('div');body.className='accordion-body';while(summary.nextSibling)body.append(summary.nextSibling);details.append(body);}
  let animation=null,closing=false;
  summary.addEventListener('click',event=>{
   if(reduced.matches||!body.animate)return;
   event.preventDefault();const start=details.open?body.getBoundingClientRect().height:0;const opening=!details.open||closing;animation?.cancel();closing=!opening;
   if(opening)details.open=true;
   body.style.overflow='hidden';const end=opening?body.scrollHeight:0;
   animation=body.animate([{height:`${start}px`,opacity:opening?0:1},{height:`${end}px`,opacity:opening?1:0}],{duration:opening?240:170,easing:'cubic-bezier(.22,1,.36,1)',fill:'forwards'});
   animation.onfinish=()=>{if(closing)details.open=false;closing=false;animation.cancel();animation=null;body.style.overflow='';};
  });
  reduced.addEventListener('change',()=>{if(animation){animation.cancel();animation=null;if(closing)details.open=false;closing=false;body.style.overflow='';}});
 });
 // Native dialogs keep Escape handling, focus trapping, and form submission.
 // Outside-backdrop clicks close only when both pointer-down and click are outside.
 document.querySelectorAll('dialog').forEach(dialog=>{
  let outside=false;
  const isOutside=e=>{const r=dialog.getBoundingClientRect();return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom;};
  dialog.addEventListener('pointerdown',e=>{outside=e.target===dialog&&isOutside(e);});
  dialog.addEventListener('click',e=>{if(outside&&e.target===dialog&&isOutside(e)){const cancel=new Event('cancel',{cancelable:true});if(dialog.dispatchEvent(cancel))dialog.close();}outside=false;});
 });
}
