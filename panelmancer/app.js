import {undoable,busy,reducedMotion} from '../shared/product-ui/interactions.js';
import { $, $$, escapeHtml, load, save, download, toast } from '../shared/common.js';
import { KEY, demo, validateProject, parseLegacyScript, auditProject, storyGraph, MAX_PANELS, addLink, updateLink, removeLink, repairLink, restoreLink, repairedLinks } from './model.js';
import {bestiary} from '../shared/bestiary.js';
import {exportStandalone} from './standalone.js';
import {importTwine1,inspectTwine1,importTwee3,importTwine2HTML} from './legacy.js';
import {createBagIt,verifyBagItArchive} from './bagit.js';
import {exportTwee3} from './twee.js';
import {registerCues,playCue,installAudioToggle} from '../shared/audio-cues.js';
registerCues({flip:'assets/audio/flip.ogg',jump:'assets/audio/jump.ogg',open:'assets/audio/open.ogg',close:'assets/audio/close.ogg',export:'assets/audio/export.ogg'});
installAudioToggle();
let project;
try { project = validateProject(load(KEY, demo)); } catch { project = validateProject(demo); toast('Damaged browser save recovered. Import a backup to restore your work.'); }
let originalSource = null;
$('#creatureTemplate').innerHTML=bestiary.map(c=>`<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)} · ${escapeHtml(c.origin)}</option>`).join('');
let selected = project.panels[0].id;
let panelFilter = '';
let mode = 'edit';
let placing = false;
const panel = () => project.panels.find(p => p.id === selected) || project.panels[0];
function warningsHtml(list){
  const items = list.map(w => '<p class="warning">' + escapeHtml(w) + '</p>').join('');
  if (list.length <= 3) return items;
  return '<details class="audit-notes"><summary>' + list.length + ' source compatibility notes</summary>' + items + '</details>';
}
function remember(label){const old=structuredClone(project),oldSource=originalSource,oldSelected=selected,oldMode=mode;undoable(label,()=>{project=old;originalSource=oldSource;selected=oldSelected;mode=oldMode;placing=false;persist();render();});}
function persist() { if (!save(KEY, project)) toast('Storage full: export this project to keep your changes.'); }
function sourceEntryFor(p){
  const sv = project.compatibility?.sourceView; if (!sv || !p.sourceTitle) return null;
  return sv.find(e => e.title === p.sourceTitle) || sv.filter(e => p.sourceTitle.startsWith(e.title)).sort((x, y) => y.title.length - x.title.length)[0] || null;
}
function limitNote(p){
  const e = sourceEntryFor(p); if (!e || !(e.macros || e.dynamic)) return '';
  return '<p class="source-limit" role="note">' + (e.macros ? 'This passage used macros that this reader does not run; its text and links are shown as a static adaptation.' : 'This passage may contain logic-controlled choices that this reader does not run; only literal links are shown.') + '</p>';
}
function renderSourceView(p){
  const box = $('#sourceView'), e = sourceEntryFor(p);
  box.hidden = !e; if (!e) return;
  const body = $('#sourceViewBody'); body.replaceChildren();
  const add = (tag, text, cls) => { const n = document.createElement(tag); n.textContent = text; if (cls) n.className = cls; body.append(n); return n; };
  add('p', 'Original passage name: ' + e.title);
  if (project.compatibility?.sourceSha256) add('p', 'SHA-256 of the imported text (UTF-8): ' + project.compatibility.sourceSha256, 'muted');
  add('p', 'Recovered source text (shown as plain text, never run):', 'muted');
  add('pre', e.raw, 'source-raw');
  add('p', 'Choices in this panel (label → destination used by the reader):', 'muted');
  const ul = document.createElement('ul');
  (p.links || []).forEach((l, idx) => { const li = document.createElement('li'); const t = String(l.target).startsWith('missing:') ? 'MISSING in the source: ' + String(l.target).slice(8) : (project.panels.find(x => x.id === l.target)?.title || l.target); li.textContent = l.label + ' → ' + t;
    if (String(l.target).startsWith('missing:')) {
      const sel = document.createElement('select'); sel.setAttribute('aria-label', 'Repair target for ' + l.label); sel.dataset.linkIndex = idx;
      project.panels.forEach(x => { const o = document.createElement('option'); o.value = x.id; o.textContent = x.title; sel.append(o); });
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn secondary'; btn.textContent = 'Repair link';
      btn.addEventListener('click', () => { remember('Link repaired'); try { repairLink(project, p.id, idx, sel.value); persist(); render(); toast('Link repaired. Undo restores the original.'); $('#sourceView [data-check-read="' + idx + '"]')?.focus(); } catch (err) { toast(err.message); } });
      li.append(' ', sel, ' ', btn);
    } else if (l.repair?.from) {
      li.textContent += ' (repaired from missing "' + l.repair.from.slice(8) + '")';
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn secondary'; btn.textContent = 'Restore original';
      btn.addEventListener('click', () => { remember('Link restored'); try { restoreLink(project, p.id, idx); persist(); render(); toast('Original missing target restored.'); $('#sourceView [data-link-index="' + idx + '"]')?.focus(); } catch (err) { toast(err.message); } });
      const check = document.createElement('button'); check.type = 'button'; check.className = 'btn ghost'; check.textContent = 'Check in Read mode'; check.dataset.checkRead = idx;
      check.setAttribute('aria-label', 'Check repaired choice "' + l.label + '" in Read mode');
      check.addEventListener('click', () => {
        mode = 'read'; selected = p.id; placing = false; render();
        const section = document.getElementById('panel-' + p.id);
        const choice = [...(section?.querySelectorAll('[data-jump]') || [])].find(b => b.dataset.jump === l.target && Number(b.dataset.linkIndex) === idx);
        section?.scrollIntoView({block:'start',behavior:reducedMotion()?'auto':'smooth'});
        choice?.focus({preventScroll:true});
      });
      li.append(' ', btn, ' ', check);
    }
    ul.append(li); });
  if (!ul.children.length) { const li = document.createElement('li'); li.textContent = 'No literal links in this passage.'; ul.append(li); }
  body.append(ul);
  if (e.macros) add('p', 'Limitation: macro markup was removed from the displayed text and is not executed.', 'source-limit');
  if (e.dynamic) add('p', 'Limitation: this passage may hold variable or logic-controlled links; only literal links are shown.', 'source-limit');
}
function updateSelected() {
  const p = panel();
  $('#sourceNotes').value = project.sourceNotes || '';
  $('#storyTitle').value = project.title; $('#panelTitle').value = p.title; $('#panelCopy').value = p.text;
  $('#panelEffect').value = p.effect; $('#hotspotLabel').value = p.hotspot?.label || '';
  $('#targetPanel').innerHTML = '<option value="">No hotspot</option>' + project.panels.filter(x=>x.id!==p.id).map(x=>`<option value="${escapeHtml(x.id)}">${escapeHtml(x.title)}</option>`).join('');
  $('#targetPanel').value = p.hotspot?.target || '';
  renderSourceView(p);
  $('#upBtn').disabled=project.panels.indexOf(p)===0; $('#downBtn').disabled=project.panels.indexOf(p)===project.panels.length-1; $('#deleteBtn').disabled=project.panels.length===1;
}
function render() {
  const p = panel();
  $('#previewTitle').textContent = project.title;
  const q = panelFilter.trim().toLowerCase();
  const shown = project.panels.map((x,i)=>({x,i})).filter(({x})=>!q||x.title.toLowerCase().includes(q));
  $('#panelCount').textContent = q ? `${shown.length} of ${project.panels.length}` : `${project.panels.length}`;
  $('#panelList').innerHTML = shown.map(({x,i})=>`<button class="panel-item ${x.id===selected?'selected':''}" data-select="${escapeHtml(x.id)}" aria-label="Edit panel ${i+1}"><img alt="" src="${escapeHtml(x.image)}"><span><small>PANEL ${String(i+1).padStart(2,'0')}</small>${escapeHtml(x.title)}</span></button>`).join('') || `<p class="muted" style="font-size:12px;margin:6px 2px">No panels match "${escapeHtml(panelFilter)}".</p>`;
  const panels = mode === 'read' ? project.panels : [p];
  $('#reader').classList.toggle('read-mode',mode==='read');
  $('#reader').innerHTML=panels.map(x=>`<section class="comic-panel ${escapeHtml(x.effect)} ${placing&&mode==='edit'?'placing':''}" data-panel="${escapeHtml(x.id)}" id="panel-${escapeHtml(x.id)}"><img alt="Artwork for ${escapeHtml(x.title)}" src="${escapeHtml(x.image)}"><div class="comic-caption"><span class="eyebrow">THE ARCHIVE · ${String(project.panels.indexOf(x)+1).padStart(2,'0')}</span><h3>${escapeHtml(x.title)}</h3><p>${escapeHtml(x.text)}</p>${limitNote(x)}</div>${x.hotspot?`<button class="hotspot" style="--hx:${x.hotspot.x}%;--hy:${x.hotspot.y}%" data-jump="${escapeHtml(x.hotspot.target)}" aria-label="${escapeHtml(x.hotspot.label)}">✦</button><span class="hotspot-label" style="--hx:${x.hotspot.x}%;--hy:${x.hotspot.y}%">${escapeHtml(x.hotspot.label)}</span>`:''}</section>`).join('');
  $('#modeBtn').textContent=mode==='edit'?'Read mode':'Edit mode';
  $('#placeBtn').disabled=mode==='read';
  $('#placeBtn').textContent=placing?'Cancel placing':'◎ Place hotspot';
  updateSelected();
  renderLinkEditor();
  renderAudit();
  renderStoryMap();
  for (const x of panels) {
    const section = document.getElementById('panel-' + x.id);
    if (!x.links?.length || !section) continue;
    const choices = document.createElement('div'); choices.className = 'branch-choices';
    for (const [linkIndex, link] of x.links.entries()) {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = link.label;
      button.dataset.jump = link.target; button.dataset.linkIndex = linkIndex; button.disabled = !project.panels.some(p => p.id === link.target);
      choices.append(button);
    }
    section.append(choices);
  }
}
$('#sourceNotes').addEventListener('input',e=>{project.sourceNotes=e.target.value;persist();});
$('#storyTitle').addEventListener('input',e=>{project.title=e.target.value;persist();$('#previewTitle').textContent=project.title;});
$('#panelTitle').addEventListener('input',e=>{panel().title=e.target.value;persist();render();});
$('#panelCopy').addEventListener('input',e=>{panel().text=e.target.value;persist();render();});
$('#panelEffect').addEventListener('change',e=>{panel().effect=e.target.value;persist();render();});
$('#hotspotLabel').addEventListener('input',e=>{if(panel().hotspot){panel().hotspot.label=e.target.value;persist();const lbl=$('.hotspot-label');if(lbl)lbl.textContent=e.target.value;}});
$('#targetPanel').addEventListener('change',e=>{const value=e.target.value;panel().hotspot=value?{x:panel().hotspot?.x??55,y:panel().hotspot?.y??35,label:panel().hotspot?.label||'Touch to continue',target:value}:null;persist();render();});
$('#panelFilter').addEventListener('input',e=>{panelFilter=e.target.value;render();});
$('#storyMapIssues')?.addEventListener('click',e=>{
  const b=e.target.closest('[data-open-panel]');if(!b)return;
  selected=b.dataset.openPanel;placing=false;mode='edit';render();
  const source=$('#sourceView');
  if(source&&!source.hidden){
    source.open=true;
    const index=b.dataset.linkIndex;
    const control=index===undefined?null:[...source.querySelectorAll('[data-link-index]')].find(el=>el.dataset.linkIndex===index);
    (control||source.querySelector('summary'))?.focus({preventScroll:true});
    source.scrollIntoView({block:'center',behavior:reducedMotion()?'auto':'smooth'});
  }else{
    $('#panelTitle')?.focus();
  }
});
$('#panelList').addEventListener('click',e=>{const item=e.target.closest('[data-select]');if(!item)return;selected=item.dataset.select;placing=false;playCue('flip');render();});
$('#addPanelBtn').addEventListener('click',()=>{if(project.panels.length>=MAX_PANELS)return toast(`Resource guard: maximum ${MAX_PANELS} panels.`);const id='p'+Math.random().toString(36).slice(2,10);project.panels.push({id,title:'New discovery',text:'Describe what happens next...',image:'assets/terminal.svg',effect:'float',hotspot:null});selected=id;placing=false;persist();render();toast('Panel created.');});
$('#deleteBtn').addEventListener('click',()=>{if(project.panels.length===1)return;remember('Panel deleted');const index=project.panels.findIndex(p=>p.id===selected);project.panels.splice(index,1);project.panels.forEach(p=>{if(p.hotspot?.target===selected)p.hotspot=null;});selected=project.panels[Math.max(0,index-1)].id;persist();render();});
function move(direction){const from=project.panels.findIndex(p=>p.id===selected),to=from+direction;if(to<0||to>=project.panels.length)return;[project.panels[from],project.panels[to]]=[project.panels[to],project.panels[from]];persist();render();}
function renderLinkEditor(){
  const box=$('#linkEditor');if(!box)return;
  const p=panel();
  const links=Array.isArray(p.links)?p.links:[];
  const others=project.panels.filter(x=>x.id!==p.id);
  box.innerHTML=links.map((link,i)=>{
    const ok=project.panels.some(x=>x.id===link.target);
    const options=(ok?'':`<option value="${escapeHtml(link.target)}">Unresolved: ${escapeHtml(link.target)}</option>`)+others.map(x=>`<option value="${escapeHtml(x.id)}"${x.id===link.target?' selected':''}>${escapeHtml(x.title)}</option>`).join('');
    return `<div class="row" style="align-items:center;gap:6px"><input class="input" style="flex:1" maxlength="100" data-link-label="${i}" value="${escapeHtml(link.label)}" aria-label="Choice ${i+1} text"/><select data-link-target="${i}" aria-label="Choice ${i+1} destination" style="max-width:46%${ok?'':';border-color:#c0392b'}">${options}</select><button class="btn ghost" type="button" data-link-remove="${i}" title="Remove choice ${i+1}">✕</button></div>`;
  }).join('') || '<p class="muted" style="font-size:12px;margin:2px 0">No branch choices on this panel.</p>';
  box.querySelectorAll('[data-link-label]').forEach(el=>el.addEventListener('input',e=>{const i=Number(e.target.dataset.linkLabel);try{updateLink(project,p.id,i,{label:e.target.value});persist();renderAudit();renderStoryMap();}catch(err){toast(err.message);}}));
  box.querySelectorAll('[data-link-target]').forEach(el=>el.addEventListener('change',e=>{const i=Number(e.target.dataset.linkTarget);try{updateLink(project,p.id,i,{target:e.target.value});persist();render();toast('Choice repaired.');}catch(err){toast(err.message);render();}}));
  box.querySelectorAll('[data-link-remove]').forEach(el=>el.addEventListener('click',e=>{const i=Number(e.currentTarget.dataset.linkRemove);try{remember('Choice removed');removeLink(project,p.id,i);persist();render();toast('Choice removed.');}catch(err){toast(err.message);}}));
}
$('#addLinkBtn').addEventListener('click',()=>{const p=panel();const fallback=project.panels.find(x=>x.id!==p.id);try{const link=addLink(project,p.id,'Continue',fallback?fallback.id:'');persist();selected=p.id;render();toast('Choice added; edit its text and destination.');}catch(err){toast(err.message);}});
$('#upBtn').addEventListener('click',()=>move(-1));$('#downBtn').addEventListener('click',()=>move(1));
$('#modeBtn').addEventListener('click',()=>{mode=mode==='edit'?'read':'edit';placing=false;playCue(mode==='read'?'open':'close');render();});
let mapOpen=false;
$('#mapBtn').addEventListener('click',()=>{mapOpen=!mapOpen;renderStoryMap();});
const NODE_W=132,NODE_H=44,ROW_H=74,COL_W=150,PAD=14;
function renderStoryMap(){
  const section=$('#storyMap');if(!section)return;
  section.hidden=!mapOpen;
  $('#mapBtn').textContent=mapOpen?'Hide route map':'Route map';
  if(!mapOpen)return;
  let graph;
  try{graph=storyGraph(project);}catch(error){$('#storyMapMeta').textContent='Route map unavailable: '+error.message;$('#storyMapSvg').innerHTML='';return;}
  const {nodes,edges,rows,maxLanes,audit}=graph;
  $('#storyMapMeta').textContent=`${nodes.length} boxes · ${edges.length} routes · ${audit.broken} unresolved · ${audit.unreachable} unreachable · ${audit.endings} endings`;
  const issues=$('#storyMapIssues');
  if(issues){issues.replaceChildren(...auditProject(project).broken.map(b=>{const li=document.createElement('li');const text=document.createElement('span');text.textContent='"'+b.label+'" in "'+b.from+'" points to a passage that is not in the story ('+String(b.target).replace(/^missing:/,'')+'). ';const btn=document.createElement('button');btn.type='button';btn.className='btn ghost';btn.textContent='Open passage';btn.dataset.openPanel=b.panelId;if(Number.isInteger(b.linkIndex))btn.dataset.linkIndex=b.linkIndex;li.append(text,btn);return li;}));}
  const W=Math.max(260,maxLanes*COL_W+PAD*2),H=Math.max(120,rows*ROW_H+PAD*2);
  const pos=new Map();
  const rowSizes=new Map();
  for(const n of nodes)rowSizes.set(n.depth,(rowSizes.get(n.depth)||0)+1);
  for(const n of nodes){const count=rowSizes.get(n.depth),offset=(maxLanes-count)*COL_W/2;pos.set(n.id,{x:PAD+offset+n.lane*COL_W+NODE_W/2,y:PAD+n.depth*ROW_H+NODE_H/2});}
  let svg='';
  for(const e of edges){const a=pos.get(e.from),b=pos.get(e.to);if(!a||!b)continue;
    const mid=(a.y+b.y)/2;
    svg+=`<path d="M${a.x},${a.y+NODE_H/2} C${a.x},${mid} ${b.x},${mid} ${b.x},${b.y-NODE_H/2}" fill="none" stroke="${e.broken?'#c0392b':'#7f93a8'}" stroke-width="${e.broken?1.8:1.2}"${e.broken?' stroke-dasharray="5 4"':''}/>`;}
  for(const n of nodes){const c=pos.get(n.id);if(!c)continue;
    const cls=n.missing?'missing':n.unreachable?'unreachable':n.id===selected?'selected':'';
    const fill=n.missing?'#fdecea':n.unreachable?'#f2f4f6':n.id===selected?'#fff4e5':'#ffffff';
    const stroke=n.missing?'#c0392b':n.unreachable?'#b9c4cd':n.id===selected?'#c94b21':'#4d6b84';
    const label=n.title.length>18?n.title.slice(0,17)+'…':n.title;
    svg+=`<g data-map-select="${escapeHtml(n.id)}" style="cursor:${n.missing?'default':'pointer'}"><rect x="${c.x-NODE_W/2}" y="${c.y-NODE_H/2}" width="${NODE_W}" height="${NODE_H}" rx="9" fill="${fill}" stroke="${stroke}" stroke-width="${n.id===selected?2.4:1.4}"${n.missing?' stroke-dasharray="5 4"':''} opacity="${n.unreachable?0.75:1}"/><text x="${c.x}" y="${c.y+4}" text-anchor="middle" font-size="11.5" fill="#26333f">${escapeHtml(label)}${n.ending?' ◼':''}</text></g>`;}
  const svgEl=$('#storyMapSvg');
  svgEl.setAttribute('viewBox',`0 0 ${W} ${H}`);
  svgEl.style.minWidth=W+'px';svgEl.style.height=H+'px';
  svgEl.innerHTML=svg;
  svgEl.querySelectorAll('[data-map-select]').forEach(g=>g.addEventListener('click',()=>{const id=g.getAttribute('data-map-select');if(!project.panels.some(x=>x.id===id))return;selected=id;mode='edit';render();document.getElementById('panel-'+id)?.scrollIntoView({block:'nearest'});}));
}
$('#placeBtn').addEventListener('click',()=>{if(!panel().hotspot){const fallback=project.panels.find(p=>p.id!==selected);if(!fallback)return toast('Add a second panel before placing a hotspot.');panel().hotspot={x:50,y:38,label:'Touch to continue',target:fallback.id};}placing=!placing;persist();render();});
$('#reader').addEventListener('click',e=>{const jump=e.target.closest('[data-jump]');if(jump){if(mode==='edit')return toast('Switch to Read mode to follow your story.');const target=$(`#panel-${CSS.escape(jump.dataset.jump)}`);if(target){playCue('jump');target.scrollIntoView({block:'start',behavior:'smooth'});}return;}if(placing && mode==='edit'){const box=e.target.closest('.comic-panel');if(!box)return;const rect=box.getBoundingClientRect();panel().hotspot.x=Math.round(Math.max(5,Math.min(95,(e.clientX-rect.left)/rect.width*100)));panel().hotspot.y=Math.round(Math.max(5,Math.min(80,(e.clientY-rect.top)/rect.height*100)));placing=false;persist();render();toast('Hotspot placed.');}});
$('#panelImage').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;if(file.size>2*1024*1024)return toast('Please choose an image smaller than 2 MB.');if(!['image/png','image/jpeg','image/webp','image/avif'].includes(file.type))return toast('PNG, JPEG, WebP or AVIF only. SVG uploads are not accepted.');const reader=new FileReader();reader.onload=()=>{panel().image=reader.result;persist();render();toast('Panel artwork updated.');};reader.readAsDataURL(file);e.target.value='';});
$('#exportBtn').addEventListener('click',()=>{download('panelmancer-'+(project.title||'story').toLowerCase().replace(/[^a-z0-9]+/g,'-')+'.json',project);toast('Story exported as JSON.');playCue('export');});
$('#exportTweeBtn').addEventListener('click',()=>{
 try{
  const result=exportTwee3(project);
  if(result.dynamic&&!window.confirm('This story contains macro or variable text that Panelmancer preserved but did not run.\n\nIn Twine, that text may become active again. Review it before publishing.\n\nExport Twee 3 source anyway?'))return;
  const safeName=(project.title||'story').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'story';
  download('panelmancer-'+safeName+'.twee',result.twee,'text/plain;charset=utf-8');
  toast(`Twee 3 source exported: ${result.passageCount} passages, ${result.linkCount} links${result.unresolved?`, ${result.unresolved} unresolved route(s) kept visible`:''}. Open it in Twine to keep editing.`);
  playCue('export');
 }catch(error){toast('Twee 3 export failed: '+error.message);}
});
$('#importFile').addEventListener('change',async e=>{try{const file=e.target.files[0];if(!file)return;if(file.size>14*1024*1024)throw new Error('Comic files must be smaller than 14 MB.');const candidate=validateProject(JSON.parse(await file.text()));remember('Comic imported');project=candidate;originalSource=null;selected=project.panels[0].id;mode='edit';placing=false;persist();render();toast('Comic imported. Original source must be reattached for a complete BagIt package.');}catch(err){toast('Import failed: '+err.message);}e.target.value='';});
$('#resetBtn').addEventListener('click',()=>{remember('Demo restored');project=validateProject(demo);originalSource=null;selected='p1';placing=false;mode='edit';persist();render();toast('Demo restored.');});
render();

// Revive text-based hypermedia card stacks with :: card headings and [[target]] links.
$('#legacyFile').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>128*1024)throw new Error('Please use a text file under 128 KB.');const sourceText=await file.text();const parsed=parseLegacyScript(sourceText);remember('Legacy story imported');project=parsed;originalSource={name:file.name,mime:file.type||'text/plain',content:sourceText};if(project.compatibility&&globalThis.crypto?.subtle){try{const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(sourceText));project.compatibility.sourceSha256=[...new Uint8Array(d)].map(b=>b.toString(16).padStart(2,'0')).join('');}catch{}}selected=project.panels[0].id;mode='edit';placing=false;persist();render();toast('Legacy card stack revived as a webtoon.');}catch(err){toast('Legacy import: '+err.message);}finally{e.target.value='';}});
$('#addCreatureBtn').addEventListener('click',()=>{if(project.panels.length>=MAX_PANELS)return toast(`Resource guard: maximum ${MAX_PANELS} panels.`);const creature=bestiary.find(c=>c.id===$('#creatureTemplate').value);if(!creature)return;const newId='lore-'+Math.random().toString(36).slice(2,9);const previous=panel();project.panels.push({id:newId,title:creature.tag+' — '+creature.name,text:`${creature.lore} ${creature.mechanic}`.slice(0,320),image:'assets/echo.svg',effect:'flicker',hotspot:null});if(!previous.hotspot)previous.hotspot={x:74,y:25,label:'Meet '+creature.name,target:newId};selected=newId;persist();render();toast('Encounter added; edit it into your own story.');});
$('#exportHtmlBtn').addEventListener('click',async()=>{try{await busy('legacy-export',$('#reader'),()=>exportStandalone(project));toast('Offline interactive reader exported.');playCue('export');}catch(err){toast('HTML export failed: '+err.message);}});
$('#exportBagBtn').addEventListener('click',async()=>{
 try{
  const safeName=(project.title||'story').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,50)||'story';
  const routes=auditProject(project);
  const sourceFilename=originalSource?String(originalSource.name||'original-source.txt').split(/[\\/]/).pop().replace(/[^a-zA-Z0-9._-]/g,'_').slice(0,120)||'original-source.txt':null;
  const sourcePath=sourceFilename?'data/original-source/'+sourceFilename:null;
  const provenance={'@context':{prov:'http://www.w3.org/ns/prov#',schema:'https://schema.org/',premis:'http://www.loc.gov/premis/rdf/v3/'},'@graph':[
   {'@id':'urn:panelmancer:source','@type':'prov:Entity','schema:name':originalSource?.name||'Original source not attached','premis:formatName':originalSource?.mime||'unknown'},
   {'@id':'urn:panelmancer:import','@type':'prov:Activity','schema:name':'Static story import and compatibility review','prov:used':sourcePath?{'@id':sourcePath}:{'@id':'urn:panelmancer:source'},'prov:endedAtTime':new Date().toISOString(),'premis:eventType':'ingestion','premis:eventOutcome':'Static subset; unsupported behavior is documented.'},
   {'@id':'urn:panelmancer:project','@type':'prov:Entity','schema:name':project.title,'prov:wasGeneratedBy':{'@id':'urn:panelmancer:import'},'prov:wasDerivedFrom':sourcePath?{'@id':sourcePath}:{'@id':'urn:panelmancer:source'}}
  ]};
  const payload=[
   {path:'data/panelmancer-project.json',content:JSON.stringify(project,null,2)},
   {path:'data/preservation-report.json',content:JSON.stringify({schema:'panelmancer-preservation-report-v1',title:project.title,provenance:project.provenance,compatibility:project.compatibility||null,warnings:project.warnings||[],repairs:repairedLinks(project),routes},null,2)},
   {path:'data/source-notes.txt',content:project.sourceNotes||'No source notes were recorded.'},
   {path:'data/provenance.json',content:JSON.stringify(provenance,null,2)},
   {path:'data/README.txt',content:'Panelmancer BagIt 1.0 preservation export.\n\nThe project JSON contains the restored static story, passage tags and source metadata. The preservation report describes retained links, omissions and unsupported behavior. This is not a claim of original runtime equivalence.\n'}
  ];
  if(originalSource){
   payload.push({path:sourcePath,content:originalSource.content});
   payload.push({path:'data/original-source-record.json',content:JSON.stringify({name:originalSource.name,mime:originalSource.mime||'text/plain',included:true,bytes:new TextEncoder().encode(originalSource.content).length},null,2)});
  }else{
   payload.push({path:'data/original-source-not-attached.txt',content:'The original source file was not attached to this editor session. Re-import the original file and export the BagIt archive again to include its exact bytes. This bag contains the restored project and preservation report only.'});
  }
  const bag=await createBagIt({payload,identifier:'panelmancer-'+safeName});
  const verified=await verifyBagItArchive(bag.archive);
  if(!verified.valid)throw new Error('The generated BagIt archive failed verification: '+verified.errors.join('; '));
  const blob=new Blob([bag.archive],{type:'application/x-tar'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='panelmancer-'+safeName+'-bagit.tar';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  toast('BagIt 1.0 archive created: '+bag.payloadFiles+' payload files, '+bag.payloadBytes+' bytes. '+(originalSource?'Original source included.':'Original source not attached; see archive notice.'));
 }catch(error){toast('BagIt export failed: '+error.message);}
});


function renderAudit() {
  const report = auditProject(project);
  const taggedPassages = project.panels.filter(p => p.tags?.length).length;
  const lines = project.panels.map(p => `<li>${escapeHtml(p.title)} → ${(p.links || []).map(l => escapeHtml(l.label) + ': ' + escapeHtml(project.panels.find(x => x.id === l.target)?.title || l.target)).join('; ') || (p.hotspot ? 'touch hotspot' : 'ending')}${p.tags?.length ? '<small>Tags: '+p.tags.map(escapeHtml).join(', ')+'</small>' : ''}</li>`).join('');
  const preservation = project.compatibility?.preservation;
  const excluded = project.compatibility?.excludedPassageMetadata || [];
  const repairs = repairedLinks(project);
  const repairsHtml = repairs.length ? `<details class="preservation-diff" open><summary>Reviewer repairs (${repairs.length})</summary><ul>${repairs.map(r=>`<li>${escapeHtml(r.label)}: missing “${escapeHtml(r.from)}” → ${escapeHtml(project.panels.find(p=>p.id===r.to)?.title||r.to)}</li>`).join('')}</ul><p>These are reviewer choices, not links present in the source. Restore original in the source view to reverse one.</p></details>` : '';
  const excludedHtml = excluded.length ? `<details class="preservation-diff"><summary>Excluded source passages (${excluded.length})</summary><ul>${excluded.map(item=>`<li><strong>${escapeHtml(item.title)}</strong> · ${escapeHtml(item.reason)}${item.tags?.length ? ' · tags: '+item.tags.map(escapeHtml).join(', ') : ''}</li>`).join('')}</ul><p>These records are not rendered as reader panels. Their source bytes remain in the original file or preservation archive when that file is attached.</p></details>` : '';
  const preservationHtml = preservation ? `<section class="preservation-diff"><h4>Original → restored graph</h4><p>${preservation.preservedLinks} / ${preservation.sourceStaticLinks} supported static links preserved · ${preservation.restoredPassages} / ${preservation.sourcePassages} passages restored</p><p class="${preservation.exactStaticGraph?'':'warning'}">${preservation.exactStaticGraph?'Static graph matches the supported source links.':'Differences need review before sharing.'}</p>${preservation.omittedPassages.length?'<p>Omitted: '+preservation.omittedPassages.map(escapeHtml).join(', ')+'</p>':''}${preservation.unresolvedSourceLinks.length?'<p>Unresolved source links: '+preservation.unresolvedSourceLinks.length+'</p>':''}${preservation.missingLinks.length?'<p>Missing restored links: '+preservation.missingLinks.length+'</p>':''}${preservation.addedOrChangedLinks.length?'<p>Added or changed links: '+preservation.addedOrChangedLinks.length+'</p>':''}${preservation.macroPassagesNotExecuted.length?'<p>Macros not executed: '+preservation.macroPassagesNotExecuted.map(escapeHtml).join(', ')+'</p>':''}</section>` : '';

  document.getElementById('storyAudit').innerHTML = `<h3>Preservation report</h3>${preservationHtml}${excludedHtml}${repairsHtml}${project.compatibility ? '<p class="warning">' + 'Imported from '+escapeHtml(project.compatibility.format||'interactive fiction')+'. '+(project.compatibility.status === 'review-required' ? 'Static adaptation with source compatibility limits. Original behavior is not fully restored.' : 'Static-link subset imported. This is not a claim of full runtime compatibility.')+' '+taggedPassages+' passage(s) retain source tags.' + '</p>' : ''}<p>${escapeHtml(project.provenance || 'Original editor project')} · ${report.passageCount} passages · ${report.endings.length} endings</p><p class="${report.broken.length ? 'warning' : ''}">${report.broken.length} broken links · ${report.unreachable.length} unreachable passages</p>${report.omittedLinks && report.omittedLinks.length ? '<p>' + report.omittedLinks.length + ' links lead to passages deliberately omitted from this excerpt.</p>' : ''}${warningsHtml(project.warnings || [])}<details><summary>Inspect story routes</summary><ol>${lines}</ol></details>${report.broken.length ? '<button class="btn secondary" id="showRouteIssues">Show route issues</button>' : ''}<button class="btn ghost" id="downloadPreservation">Download restoration report</button>`;
  document.getElementById('downloadPreservation').addEventListener('click',()=>download('panelmancer-restoration-report.json',{schema:'panelmancer-restoration-report-v1',title:project.title,provenance:project.provenance,sourceNotes:project.sourceNotes||'',compatibility:project.compatibility||null,warnings:project.warnings||[],routes:report,repairs}));
  document.getElementById('showRouteIssues')?.addEventListener('click',()=>{
    mapOpen=true;renderStoryMap();
    const first=$('#storyMapIssues button');
    (first||$('#storyMap')).scrollIntoView({block:'center',behavior:reducedMotion()?'auto':'smooth'});
    first?.focus({preventScroll:true});
  });
}
function showRestorationSummary() {
  const report = auditProject(project);
  const preservation = project.compatibility?.preservation;
  const dialog = document.getElementById('restorationSummary');
  const statsDiv = document.getElementById('restorationStats');
  const auditSection = document.getElementById('storyAudit');
  if (!dialog || !statsDiv || !preservation) return;

  // Build restoration stats summary
  const sourceGaps = preservation.unresolvedSourceLinks.length;
  const stats = [
    {label: 'Passages', value: preservation.restoredPassages, total: preservation.sourcePassages},
    {label: 'Supported links', value: preservation.preservedLinks, total: preservation.sourceStaticLinks},
    {label: 'Source gaps', value: sourceGaps, warning: sourceGaps > 0},
    {label: 'Route status', value: report.broken.length === 0 ? 'Ready' : 'Needs repair', warning: report.broken.length > 0}
  ];

  statsDiv.innerHTML = '<div class="restoration-stats">' + stats.map(s => {
    const content = s.total !== undefined ? `<strong>${s.value}</strong> <span>of ${s.total} ${s.label.toLowerCase()}</span>` : `<strong${s.warning ? ' style="color:#a8430f"' : ''}>${s.value}</strong> <span>${s.label}</span>`;
    return `<div class="restoration-stat">${content}</div>`;
  }).join('') + '</div>';
  const limits = dialog.querySelector('#restorationLimits');
  if (limits) limits.textContent = 'Static copy: literal links only; macros, scripts, original styling and embedded media are not restored.' + (sourceGaps ? ' A source gap must be repaired before that route works.' : '');

  // Set up buttons
  const reviewBtn = dialog.querySelector('#restorationReviewBtn');
  const closeBtn = dialog.querySelector('#restorationCloseBtn');
  if (reviewBtn) {
    reviewBtn.onclick = () => {
      dialog.close();
      // Transfer focus to audit section and scroll
      if (auditSection) {
        auditSection.setAttribute('tabindex', '-1');
        auditSection.scrollIntoView({behavior: reducedMotion() ? 'auto' : 'smooth'});
        auditSection.focus({preventScroll:true});
      }
    };
  }
  if (closeBtn) {
    closeBtn.onclick = () => dialog.close();
  }

  // Set modal accessible name before showing
  const accessibleLabel = report.broken.length === 0
    ? `Story restored successfully: ${preservation.restoredPassages} of ${preservation.sourcePassages} passages, ${preservation.preservedLinks} of ${preservation.sourceStaticLinks} supported links`
    : `Story restored with ${report.broken.length} broken link${report.broken.length === 1 ? '' : 's'} needing repair`;
  dialog.setAttribute('aria-label', accessibleLabel);

  // Show dialog with focus
  dialog.showModal();
}
async function useTwine(html, sourceInfo = null, sample = null) {
  const compatibility = inspectTwine1(html);
  if (compatibility.status === 'review-required' && !window.confirm('This will be a static adaptation, not a faithful runtime restoration.\n\n' + compatibility.issues.join('\n\n') + '\n\nContinue with a static copy? Cancel keeps your current project unchanged.')) return;
  const next = importTwine1(html);
  if (sample?.note) next.sourceNotes += '\n\n' + sample.note;
  if (sample?.provenance) next.provenance = sample.provenance;
  if (next.compatibility && globalThis.crypto?.subtle) { try { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(html)); next.compatibility.sourceSha256 = [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join(''); } catch {} }
  remember('Twine story imported');
  project = next; originalSource = sourceInfo; selected = project.panels[0].id; mode = 'edit'; placing = false;
  persist(); render(); showRestorationSummary();
}
document.getElementById('twineFile').addEventListener('change', async e => {
  try { const file = e.target.files[0]; if (!file) return; if (file.size > 2_000_000) throw new Error('Maximum 2 MB.'); const sourceText=await file.text();await useTwine(sourceText,{name:file.name,mime:file.type||'text/html',content:sourceText}); }
  catch (error) { toast(error.message); } finally { e.target.value = ''; }
});
document.getElementById('twineDemo').addEventListener('click', async () => {
  try { const response = await fetch('assets/twine1-demo.html'); if (!response.ok) throw new Error('Could not load the local example.'); const sourceText=await response.text();await useTwine(sourceText,{name:'twine1-demo.html',mime:'text/html',content:sourceText}); }
  catch (error) { toast(error.message); }
});
// New original practice sample: one intentional source gap for reversible repair.
const PRACTICE_NOTE = 'Provenance: The Lighthouse Ledger is an original practice sample written for Panelmancer (2026), not a historical or recovered work. Its "Follow the missing page" choice intentionally points to the absent passage "Margin" so you can practise a reversible repair. Retarget it to any existing passage; the original target is kept in the repair record and can be restored.';
document.getElementById('twinePractice').addEventListener('click', async () => {
  try {
    const response = await fetch('assets/twine1-repair-practice.html');
    if (!response.ok) throw new Error('Could not load the local practice sample.');
    const sourceText = await response.text();
    await useTwine(sourceText, {name:'twine1-repair-practice.html', mime:'text/html', content:sourceText}, {note:PRACTICE_NOTE,provenance:'Twine 1 HTML · original practice sample'});
  } catch (error) { toast(error.message); }
});
// Bundled genuine historical narrative: Dead Soul (2013) by Ms. Tea, CC BY 3.0.
// Bytes are the original from https://github.com/mistydemeo/deadsoul with two edits (a personal email address and the excluded timedinsert script passage removed; see ATTRIBUTION). The
// credit block below records source, license and the documented macro exception.
const DEAD_SOUL_CREDIT = 'Source: Dead Soul (2013) by Ms. Tea. Original file: https://github.com/mistydemeo/deadsoul/blob/master/deadsouls.html . Licensed under Creative Commons Attribution 3.0 Unported (https://creativecommons.org/licenses/by/3.0/deed.en_US). Leon Arnott\'s timedinsert macro is excluded from that license and is not executed in this static adaptation. Changes: passages rendered as plain-text panels; original styling, scripts and macros are not restored.';
document.getElementById('twineHistorical').addEventListener('click', async () => {
  try {
    const response = await fetch('assets/twine1-dead-soul.html');
    if (!response.ok) throw new Error('Could not load the bundled historical story.');
    const sourceText = await response.text();
    await useTwine(sourceText, {name:'twine1-dead-soul.html', mime:'text/html', content:sourceText}, {note:DEAD_SOUL_CREDIT});
  } catch (error) { toast(error.message); }
});
function useExternalStory(next, label, success, sourceInfo = null) {
  if(next.compatibility?.status==='review-required'&&!window.confirm(
    'This source contains behavior or assets that the static reader does not execute or restore.\n\n'+
    (next.compatibility.issues||[]).join('\n\n')+
    '\n\nContinue with a reviewed static copy? Cancel keeps your current project unchanged.'
  ))return;
  remember(label);
  project=next;originalSource=sourceInfo;selected=project.panels[0].id;mode='edit';placing=false;
  persist();render();toast(success);
}
document.getElementById('tweeFile').addEventListener('change',async e=>{
  try{const file=e.target.files[0];if(!file)return;if(file.size>2_000_000)throw new Error('Maximum 2 MB.');const sourceText=await file.text();useExternalStory(importTwee3(sourceText),'Twee 3 story imported','Twee 3 passages restored. Review the preservation report and source notes.',{name:file.name,mime:file.type||'text/plain',content:sourceText});}
  catch(error){toast(error.message);}finally{e.target.value='';}
});
document.getElementById('tweeDemo').addEventListener('click',async()=>{
  try{const response=await fetch('assets/twee3-demo.twee');if(!response.ok)throw new Error('Could not load the local Twee 3 example.');const sourceText=await response.text();useExternalStory(importTwee3(sourceText),'Twee 3 example imported','Twee 3 example restored. Inspect its tags, metadata and unsupported behavior.',{name:'twee3-demo.twee',mime:'text/plain',content:sourceText});}
  catch(error){toast(error.message);}
});
document.getElementById('twine2File').addEventListener('change',async e=>{
  try{const file=e.target.files[0];if(!file)return;if(file.size>5_000_000)throw new Error('Maximum 5 MB.');const sourceText=await file.text();useExternalStory(importTwine2HTML(sourceText),'Twine 2 story imported','Twine 2 passages restored. Review the preservation report and source notes.',{name:file.name,mime:file.type||'text/html',content:sourceText});}
  catch(error){toast(error.message);}finally{e.target.value='';}
});
document.getElementById('twine2Demo').addEventListener('click',async()=>{
  try{const response=await fetch('assets/twine2-demo.html');if(!response.ok)throw new Error('Could not load the local Twine 2 example.');const sourceText=await response.text();useExternalStory(importTwine2HTML(sourceText),'Twine 2 example imported','Twine 2 example restored. Review its unsupported macro behavior.',{name:'twine2-demo.html',mime:'text/html',content:sourceText});}
  catch(error){toast(error.message);}
});

