// The rooftop has three discrete views. Its artwork never navigates by scrolling.
export function nextCorner(index,direction){return Math.max(0,Math.min(2,index+direction));}
if(typeof document!=='undefined'){
 const ids=['radio','contacts','notes'],names=['Rooftop','People & places','Notebook'];let current=0;
 function show(index,focus=false){
  current=Math.max(0,Math.min(ids.length-1,index));document.body.dataset.corner=ids[current];
  ids.forEach((id,i)=>{const active=i===current;document.getElementById('corner-'+id).hidden=!active;const tab=document.getElementById('corner-tab-'+id);tab.setAttribute('aria-selected',String(active));tab.setAttribute('tabindex',active?'0':'-1');});
  document.getElementById('scene-left').disabled=current===0;document.getElementById('scene-right').disabled=current===ids.length-1;
  document.getElementById('scene-hint').textContent=`${current+1} of ${ids.length}: ${names[current]}`;
  if(focus)document.getElementById('corner-tab-'+ids[current]).focus();
 }
 document.getElementById('scene-left').onclick=()=>show(nextCorner(current,-1));document.getElementById('scene-right').onclick=()=>show(nextCorner(current,1));
 ids.forEach((id,i)=>{const tab=document.getElementById('corner-tab-'+id);tab.onclick=()=>show(i);tab.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();event.stopPropagation();show(event.key==='Home'?0:event.key==='End'?2:nextCorner(current,event.key==='ArrowRight'?1:-1),true);});});
 window.showRooftopCorner=show;window.turnRooftopCorner=direction=>show(nextCorner(current,direction));show(0);
}
