import {download} from '../shared/common.js';
import {repairedLinks} from './model.js';

/** Build the self-contained offline reader HTML. No network, eval or source
 * script is included. Editorial behavior rules are data interpreted by the
 * small declarative runtime below. */
export async function buildStandaloneHtml(project){
 const inline=async path=>{
  if(path.startsWith('data:image/'))return path;
  const response=await fetch(path);if(!response.ok)throw new Error('Cannot bundle '+path);
  const blob=await response.blob();return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});
 };
 const panels=await Promise.all(project.panels.map(async p=>({...p,image:await inline(p.image)})));
 const repairs=repairedLinks(project).map(r=>({...r,toTitle:project.panels.find(p=>p.id===r.to)?.title||r.to}));
 const behaviorRules=Array.isArray(project.behaviorRules)?project.behaviorRules:[];
 const data=JSON.stringify({title:project.title,panels,provenance:project.provenance||'',sourceNotes:project.sourceNotes||'',excerpt:project.excerpt||null,compatibility:project.compatibility||null,warnings:project.warnings||[],repairs,behaviorRules}).replace(/</g,'\\u003c');
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Interactive Comic</title><style>body{margin:0;background:#090a10;color:#f6f1ed;font-family:system-ui,sans-serif}header{position:sticky;top:0;z-index:3;background:#0c101af2;padding:16px;text-align:center;font-weight:700}.comic{max-width:700px;margin:auto}.panel{min-height:530px;position:relative;isolation:isolate;display:flex;align-items:end;scroll-margin-top:60px;border-bottom:9px solid #0b0c13;overflow:hidden}.panel img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-2}.panel:after{content:'';position:absolute;inset:0;z-index:-1;background:linear-gradient(transparent 30%,#090a11ed 96%)}.caption{padding:80px 24px 35px;width:100%;box-sizing:border-box;overflow-wrap:anywhere;background:linear-gradient(180deg,transparent,#090a11eb 65px)}.caption h2{font:600 38px system-ui,sans-serif;margin:0}.caption p{font-size:15px;line-height:1.7}.hotspot{position:absolute;border:1px solid #ffddb2;background:#362220bb;color:white;padding:14px;border-radius:30px;font-weight:700;box-shadow:0 0 25px #ffbc6c99;cursor:pointer}.branch{background:#172f36;color:white;padding:12px;margin:8px 6px 0 0;border:1px solid #adcfc2;border-radius:10px;min-height:44px}footer{text-align:center;color:#a1afb7;padding:35px;font-size:12px}#chapters{position:absolute;right:14px;top:12px;font-size:11px;font-weight:400}#chapters summary{cursor:pointer;padding:7px 11px;border:1px solid #ffffff30;border-radius:9px;background:#141a24cc;list-style:none}#chapters summary::-webkit-details-marker{display:none}#chapters nav{position:absolute;right:0;top:36px;width:min(300px,86vw);max-height:46vh;overflow-y:auto;background:#0c101af8;border:1px solid #ffffff22;border-radius:11px;padding:7px;text-align:left;box-shadow:0 14px 40px #000a}#chapters nav a{display:block;padding:8px 10px;border-radius:7px;color:#e8e2da;font-size:12px;line-height:1.35}#chapters nav a:hover{background:#1d2733}#chapters nav a small{color:#8d9aa5;margin-right:7px;font-size:10px}.behavior-panel{max-width:660px;margin:18px auto;padding:16px;border:1px solid #e0c48b;border-radius:12px;background:#17131a;line-height:1.5}.behavior-panel h2{font-size:18px;margin:0 0 6px}.behavior-panel p{font-size:13px}.flag-toggle{display:inline-flex;align-items:center;gap:8px;min-height:44px;margin:4px 12px 4px 0;padding:8px 10px;border:1px solid #ffffff30;border-radius:9px;background:#141a24;cursor:pointer}.flag-toggle input{width:20px;height:20px}.behavior-rule{margin:14px 0 0;padding:12px;border:1px solid #e0c48b;border-radius:10px;background:#100d14}.behavior-rule>small{color:#e0c48b;font-weight:700;letter-spacing:.04em}.behavior-branches{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px}.behavior-branch{padding:10px;border:1px solid #ffffff28;border-radius:9px;background:#141a24}.behavior-branch[data-active=true]{border-color:#e0c48b;box-shadow:0 0 0 2px #e0c48b33}.behavior-branch strong{font-size:12px}.behavior-branch p{font-size:14px;min-height:1.5em}.behavior-branch .branch{font-size:12px;min-height:44px}button:focus-visible,input:focus-visible,summary:focus-visible{outline:3px solid #fff;outline-offset:2px}@media(max-width:560px){.behavior-branches{grid-template-columns:1fr}.caption{padding:80px 18px 24px}.caption h2{font-size:30px}}@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}</style></head><body><header id="title"><span id="titleText"></span><details id="chapters" hidden><summary></summary><nav id="chapterList" aria-label="Chapter index"></nav></details></header><main class="comic" id="reader"></main><footer>Made with Panelmancer · Offline interactive HTML · Original or user-supplied art</footer><script id="payload" type="application/json">${data}</script><script>
const story=JSON.parse(document.getElementById('payload').textContent);
if(story.compatibility){const details=document.createElement('details');details.style.cssText='max-width:660px;margin:18px auto;padding:16px;border:1px solid #adcfc2';const summary=document.createElement('summary');summary.textContent='Restoration limits: static adaptation';details.append(summary);const note=document.createElement('p');note.textContent='Original macros, scripts, styling and embedded media may not be restored. This reader is an adaptation of the supported static-link subset.';details.append(note);for(const issue of story.compatibility.issues||[]){const p=document.createElement('p');p.textContent=issue;details.append(p);}document.getElementById('reader').before(details);}
if(story.sourceNotes||story.provenance||story.repairs.length){
 const section=document.createElement('section');
 section.className='source-notes';
 section.style.cssText='max-width:660px;margin:18px auto;padding:16px;border:1px solid #adcfc2;overflow-wrap:anywhere;line-height:1.5';
 const heading=document.createElement('h2');
 heading.textContent='Source and adaptation notes';
 section.append(heading);
 if(story.provenance){const p=document.createElement('p');p.textContent='Project provenance: '+story.provenance;section.append(p);}
 if(story.sourceNotes){const p=document.createElement('p');p.style.whiteSpace='pre-wrap';p.textContent=story.sourceNotes;section.append(p);}
 if(story.repairs.length){
  const repairHeading=document.createElement('h3');
  repairHeading.textContent='Route repairs in this edition';
  const list=document.createElement('ul');
  for(const repair of story.repairs){
   const item=document.createElement('li');
   item.textContent=repair.label+' originally pointed to the missing passage “'+repair.from+'”. The editor linked it to “'+repair.toTitle+'”.';
   list.append(item);
  }
  section.append(repairHeading,list);
 }
 const caveat=document.createElement('small');
 caveat.textContent='Notes supplied by the source file or adapter, not an independent verification of authorship or rights.';
 section.append(caveat);
 document.getElementById('reader').before(section);
}
document.getElementById('titleText').textContent=story.title;
for(const p of story.panels){const section=document.createElement('section');section.className='panel';section.id='panel-'+p.id;const img=document.createElement('img');img.src=p.image;img.alt='Panel illustration: '+p.title;section.append(img);const caption=document.createElement('div');caption.className='caption';const h=document.createElement('h2');h.textContent=p.title;const text=document.createElement('p');text.textContent=p.text;caption.append(h,text);section.append(caption);for(const link of p.links||[]){const button=document.createElement('button');button.className='branch';const missing=String(link.target).startsWith('missing:')?String(link.target).slice(8):null;const omitted=missing&&story.excerpt&&(story.excerpt.omittedTargets||[]).includes(missing);button.textContent=omitted?link.label+' (continues in the omitted remainder)':link.label;button.disabled=!story.panels.some(x=>x.id===link.target);button.addEventListener('click',()=>document.getElementById('panel-'+link.target)?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'}));caption.append(button);}if(p.hotspot&&!(story.compatibility&&(p.links||[]).some(link=>link.target===p.hotspot.target))){const button=document.createElement('button');button.className='hotspot';button.textContent=p.hotspot.label;button.style.left=p.hotspot.x+'%';button.style.top=p.hotspot.y+'%';button.addEventListener('click',()=>document.getElementById('panel-'+p.hotspot.target)?.scrollIntoView({behavior:'smooth'}));section.append(button);}document.getElementById('reader').append(section);}
if(story.panels.length>12){var chapterBox=document.getElementById('chapters');chapterBox.hidden=false;chapterBox.querySelector('summary').textContent='Chapters · '+story.panels.length;document.getElementById('chapterList').innerHTML=story.panels.map(function(p,i){var esc=function(v){return String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');};return '<a href="#panel-'+esc(p.id)+'"><small>'+String(i+1).padStart(2,'0')+'</small>'+esc(p.title)+'</a>';}).join('');}
// Editorial declarative behavior runtime. No eval, Function constructor,
// imported scripts or original macro execution: rules are data only.
const behaviorRules=Array.isArray(story.behaviorRules)?story.behaviorRules:[];
const flagState={};
for(const rule of behaviorRules)flagState[rule.flag]=false;
const ruleViews=[];
const reduceMotion=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;
function goTo(target){if(target)document.getElementById('panel-'+target)?.scrollIntoView({behavior:reduceMotion()?'auto':'smooth'});}
function updateBehavior(){
 for(const view of ruleViews){
  const active=view.rule.flag?flagState[view.rule.flag]===true:false;
  for(const branch of view.branches){
   const selected=(branch.dataset.branch==='true')===active;
   branch.dataset.active=String(selected);
   if(selected)branch.setAttribute('aria-current','true');else branch.removeAttribute('aria-current');
  }
 }
}
if(behaviorRules.length){
 const panel=document.createElement('section');
 panel.className='behavior-panel';
 panel.setAttribute('aria-label','Editorial story flags');
 const heading=document.createElement('h2');
 heading.textContent='Story flags (editorial)';
 panel.append(heading);
 const note=document.createElement('p');
 note.textContent='These boolean flags and both paths are authored in Panelmancer, not recovered from the source. Original macros and scripts are never run.';
 panel.append(note);
 for(const flag of Object.keys(flagState)){
  const label=document.createElement('label');
  label.className='flag-toggle';
  const input=document.createElement('input');
  input.type='checkbox';
  input.dataset.flag=flag;
  input.checked=false;
  input.addEventListener('change',()=>{flagState[flag]=input.checked;updateBehavior();});
  label.append(input,document.createTextNode(' '+flag));
  panel.append(label);
 }
 document.getElementById('reader').before(panel);
}
for(const rule of behaviorRules){
 const host=document.getElementById('panel-'+rule.panelId);
 if(!host)continue;
 const box=document.createElement('section');
 box.className='behavior-rule';
 box.setAttribute('aria-label','Editorial behavior: '+rule.label);
 const badge=document.createElement('small');
 badge.textContent='EDITORIAL RULE · '+rule.label;
 box.append(badge);
 const branches=document.createElement('div');
 branches.className='behavior-branches';
 const views=[];
 for(const branchName of ['true','false']){
  const branch=document.createElement('div');
  branch.className='behavior-branch';
  branch.dataset.branch=branchName;
  const strong=document.createElement('strong');
  strong.textContent=branchName==='true'?'True path':'False path';
  const text=document.createElement('p');
  const data=branchName==='true'?rule.ifTrue:rule.ifFalse;
  text.textContent=data.text||'(No text on this path.)';
  branch.append(strong,text);
  if(data.target){
   const button=document.createElement('button');
   button.className='branch';
   button.textContent=branchName==='true'?'Follow true path':'Follow false path';
   button.disabled=!document.getElementById('panel-'+data.target);
   button.addEventListener('click',()=>goTo(data.target));
   branch.append(button);
  }
  branches.append(branch);
  views.push(branch);
 }
 box.append(branches);
 host.querySelector('.caption').append(box);
 ruleViews.push({rule,branches:views});
}
updateBehavior();
</script></body></html>`;
}

/** Bundles image bytes and a read-only interactive reader as one offline HTML file. */
export async function exportStandalone(project){
 const html=await buildStandaloneHtml(project);
 download('panelmancer-offline-reader.html',html,'text/html');
}