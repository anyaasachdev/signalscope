export const RBN_BANDS=['160m','80m','40m','30m','20m','17m','15m','12m','10m'];
export function rbnFeatures(band,stamp){
 const hour=stamp.getUTCHours()+stamp.getUTCMinutes()/60;
 const clock=[Math.sin(hour*Math.PI*2/24),Math.cos(hour*Math.PI*2/24),Math.sin(hour*Math.PI*2/12),Math.cos(hour*Math.PI*2/12)];
 const weekend=Number([0,6].includes(stamp.getUTCDay()));
 return [...RBN_BANDS.map(b=>Number(b===band)),...clock,weekend,...RBN_BANDS.flatMap(b=>[...clock,weekend].map(v=>v*Number(b===band)))];
}
export function rbnProbability(model,band,stamp=new Date()){
 const vector=rbnFeatures(band,stamp);
 if(!RBN_BANDS.includes(band)||model?.feature_version!==1||!Number.isFinite(model.intercept)||!Array.isArray(model.coefficients)||model.coefficients.length!==vector.length||!model.coefficients.every(Number.isFinite)||!vector.every(Number.isFinite))throw Error('Invalid historical model');
 const value=model.intercept+vector.reduce((sum,v,i)=>sum+v*model.coefficients[i],0);
 return 1/(1+Math.exp(-Math.max(-40,Math.min(40,value))));
}
export function nextRbnWindow(now=Date.now()){return new Date((Math.floor(now/1800000)+1)*1800000);}
if(typeof document!=='undefined'){
 const $=id=>document.getElementById(id);let model=null;
 const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 function render(){
  if(!model)return;
  if($('about-model-reports')){
   $('about-model-reports').textContent=model.scanned_reports.toLocaleString();$('about-model-days').textContent=String(model.complete_days);$('about-model-test').textContent=model.test_samples.toLocaleString();
   const gain=100*(model.baseline_metrics.brier-model.metrics.brier)/model.baseline_metrics.brier;
   $('about-model-result').textContent=`Held-out Brier score ${model.metrics.brier.toFixed(4)} versus ${model.baseline_metrics.brier.toFixed(4)} for the band-and-time baseline (${Math.abs(gain).toFixed(1)}% ${gain>=0?'lower':'higher'}). Accuracy ${(model.metrics.accuracy*100).toFixed(1)}%. Evaluation: ${model.evaluation_period.join(' to ')}. A short evaluation, not seasonal validation.`;
  }
  const end=Date.parse(model.evaluation_period?.[1]+'T23:59:59Z');
  const stale=!Number.isFinite(end)||Date.now()-end>21*86400000;
  const ready=model.status==='ready'&&!stale;
  $('rbn-status').textContent=ready?'Trained on historical RBN reports. This is a CW activity model, separate from POTA.':stale?'This model needs newer archive data before showing estimates.':'The model was trained and evaluated, but did not beat its baseline. Estimates are withheld.';
  $('rbn-predictions').replaceChildren();
  const next=nextRbnWindow();
  $('rbn-window').textContent=ready?`Next half-hour: ${next.toISOString().slice(11,16)} UTC · North American receiving network`:'';
  if(ready){
   const bandsByProb=[...RBN_BANDS].map(b=>({band:b,p:rbnProbability(model,b,next)})).sort((a,b)=>b.p-a.p);
   const note=node('p','Ranked by estimated CW activity level.','rbn-rank-note');$('rbn-predictions').append(note);
   for(const {band,p} of bandsByProb){const button=node('button',undefined,'rbn-band');button.type='button';button.setAttribute('aria-label',`Inspect ${band} in Bands`);button.append(node('span',band),node('strong',p>.95?'>95%':p<.05?'<5%':`${Math.round(p*20)*5}%`));button.onclick=()=>window.showRadioBand?.(band);$('rbn-predictions').append(button);
  }}
  $('rbn-target').textContent=model.target+'. These percentages describe network reporting activity, not your chance of making a contact.';
  $('rbn-scope').textContent=model.caveat;
  const metrics=$('rbn-evaluation');metrics.replaceChildren();
  for(const text of [`${model.complete_days} complete archive days · ${model.scanned_reports.toLocaleString()} reports scanned`,`${model.accepted_cw_na_reports.toLocaleString()} CW reports from North American receivers`,`${model.training_samples.toLocaleString()} training rows · ${model.test_samples.toLocaleString()} held-out rows`, `Training: ${model.training_period.join(' to ')}. Holdout: ${model.evaluation_period.join(' to ')}.`,`Brier score: ${model.metrics.brier.toFixed(4)}. Baseline: ${model.baseline_metrics.brier.toFixed(4)}. Lower is better.`,`Baseline: ${model.baseline}.`,`Accuracy ${(model.metrics.accuracy*100).toFixed(1)}% · precision ${model.metrics.precision.toFixed(3)} · recall ${model.metrics.recall.toFixed(3)}`])metrics.append(node('p',text));
 }
 async function load(){
  $('rbn-refresh').disabled=true;
  try{const response=await fetch('data/rbn-model.json',{cache:'no-store'});if(!response.ok)throw Error();const candidate=await response.json();rbnProbability(candidate,'20m');if(!candidate.metrics||!candidate.baseline_metrics||!candidate.training_period||!candidate.evaluation_period)throw Error();model=candidate;render();}
  catch{$('rbn-status').textContent=model?'Could not refresh the historical model. Showing the last loaded evaluation.':'Historical model has not been trained on this installation yet.';}
  finally{$('rbn-refresh').disabled=false;}
 }
 $('rbn-refresh').onclick=load;load();setInterval(render,60000);
}
