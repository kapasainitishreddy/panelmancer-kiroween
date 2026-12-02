import {download} from '../shared/common.js';
import {repairedLinks} from './model.js';
/** Bundles image bytes and a read-only interactive reader as one offline HTML file. */
export async function exportStandalone(project){
 const inline=async path=>{
  if(path.startsWith('data:image/'))return path;
  const response=await fetch(path);if(!response.ok)throw new Error('Cannot bundle '+path);
  const blob=await response.blob();return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});
 };
 const panels=await Promise.all(project.panels.map(async p=>({...p,image:await inline(p.image)})));
 const repairs=repairedLinks(project).map(r=>({...r,toTitle:project.panels.find(p=>p.id===r.to)?.title||r.to}));
 const data=JSON.stringify({title:project.title,panels,provenance:project.provenance||'',sourceNotes:project.sourceNotes||'',excerpt:project.excerpt||null,compatibility:project.compatibility||null,warnings:project.warnings||[],repairs}).replace(/</g,'\\u003c');
 const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Interactive Comic</title><style>body{margin:0;background:#090a10;color:#f6f1ed;font-family:system-ui,sans-serif}header{position:sticky;top:0;z-index:3;background:#0c101af2;padding:16px;text-align:center;font-weight:700}.comic{max-width:700px;margin:auto}.panel{min-height:530px;position:relative;isolation:isolate;display:flex;align-items:end;scroll-margin-top:60px;border-bottom:9px solid #0b0c13;overflow:hidden}.panel img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-2}.panel:after{content:'';position:absolute;inset:0;z-index:-1;background:linear-gradient(transparent 30%,#090a11ed 96%)}.caption{padding:80px 24px 35px;width:100%;box-sizing:border-box;overflow-wrap:anywhere;background:linear-gradient(180deg,transparent,#090a11eb 65px)}.caption h2{font:600 38px system-ui,sans-serif;margin:0}.caption p{font-size:15px;line-height:1.7}.hotspot{position:absolute;border:1px solid #ffddb2;background:#362220bb;color:white;padding:14px;border-radius:30px;font-weight:700;box-shadow:0 0 25px #ffbc6c99;cursor:pointer}.branch{background:#172f36;color:white;padding:12px;margin:8px 6px 0 0;border:1px solid #adcfc2;border-radius:10px;min-height:44px}footer{text-align:center;color:#a1afb7;padding:35px;font-size:12px}#chapters{position:absolute;right:14px;top:12px;font-size:11px;font-weight:400}#chapters summary{cursor:pointer;padding:7px 11px;border:1px solid #ffffff30;border-radius:9px;background:#141a24cc;list-style:none}#chapters summary::-webkit-details-marker{display:none}#chapters nav{position:absolute;right:0;top:36px;width:min(300px,86vw);max-height:46vh;overflow-y:auto;background:#0c101af8;border:1px solid #ffffff22;border-radius:11px;padding:7px;text-align:left;box-shadow:0 14px 40px #000a}#chapters nav a{display:block;padding:8px 10px;border-radius:7px;color:#e8e2da;font-size:12px;line-height:1.35}#chapters nav a:hover{background:#1d2733}#chapters nav a small{color:#8d9aa5;margin-right:7px;font-size:10px}button:focus-visible{outline:3px solid #fff}@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}</style></head><body><header id="title"><span id="titleText"></span><details id="chapters" hidden><summary></summary><nav id="chapterList" aria-label="Chapter index"></nav></details></header><main class="comic" id="reader"></main><footer>Made with Panelmancer · Offline interactive HTML · Original or user-supplied art</footer><script id="payload" type="application/json">${data}</script><script>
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
</script></body></html>`;
 download('panelmancer-offline-reader.html',html,'text/html');
}
