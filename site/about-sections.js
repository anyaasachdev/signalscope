export const ABOUT_SECTIONS=['overview','features','engineering','data'];
export function aboutSectionKey(current,key){
 const i=Math.max(0,ABOUT_SECTIONS.indexOf(current));
 if(key==='Home')return ABOUT_SECTIONS[0];
 if(key==='End')return ABOUT_SECTIONS.at(-1);
 if(key==='ArrowRight')return ABOUT_SECTIONS[(i+1)%ABOUT_SECTIONS.length];
 if(key==='ArrowLeft')return ABOUT_SECTIONS[(i+ABOUT_SECTIONS.length-1)%ABOUT_SECTIONS.length];
 return null;
}
if(typeof document!=='undefined'){
 const page=document.getElementById('tab-about');
 function select(key,focus=false){
  if(!ABOUT_SECTIONS.includes(key))return;
  for(const name of ABOUT_SECTIONS){
   const active=name===key,tab=document.getElementById(`about-tab-${name}`);
   tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;
   document.getElementById(`about-panel-${name}`).hidden=!active;
  }
  page.scrollTop=0;
  if(focus)document.getElementById(`about-tab-${key}`).focus();
 }
 for(const key of ABOUT_SECTIONS){
  const tab=document.getElementById(`about-tab-${key}`);
  tab.addEventListener('click',()=>select(key));
  tab.addEventListener('keydown',event=>{
   const next=aboutSectionKey(key,event.key);
   if(next){event.preventDefault();event.stopPropagation();select(next,true);}
  });
 }
}
