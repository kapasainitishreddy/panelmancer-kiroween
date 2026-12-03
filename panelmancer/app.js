import {undoable,busy,reducedMotion} from '../shared/product-ui/interactions.js';
import { $, $$, escapeHtml, load, save, download, toast } from '../shared/common.js';
import { KEY, demo, validateProject, parseLegacyScript, auditProject, storyGraph, MAX_PANELS, addLink, updateLink, removeLink, repairLink, restoreLink, repairedLinks, addBehaviorRule, updateBehaviorRule, removeBehaviorRule, isCanonicalDemo } from './model.js';
import {bestiary} from '../shared/bestiary.js';
import {exportStandalone,buildStandaloneHtml} from './standalone.js';
import {importTwine1,inspectTwine1,importTwee3,importTwine2HTML} from './legacy.js';

import {exportTwee3} from './twee.js';
import {buildRestorationProof,reimportProject} from './proof.js';
import {createRouteRehearsal,rehearsalChoices,stepRouteRehearsal,stepBackRouteRehearsal,resetRouteRehearsal,rehearsalReport} from './rehearsal.js';
import {endingRouteData,compareEndingRoutes} from './endings.js';
import {buildReleaseAudit,flaggedRows,releaseAuditCsv} from './audit.js';
import {hasImportedSource,importedDestinations,repairedSourceRows,unresolvedSourceRepairs,workbenchStatus,workbenchSignature,validateRepair} from './workbench.js';
import {createPortableArchive,readPortableArchive,MAX_ARCHIVE_BYTES} from './archive.js';
import {parsePostcard,PostcardError,MAX_POSTCARD_BYTES} from './postcard.js';
import {readRecovery,readRecoveryBytes,restoreRecoveryBytes,snapshotBeforeReplacement,restoreRecoverySnapshot} from './recovery.js';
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
// Restoration workbench session state. The repair draft is deliberately not
// persisted and never touches the project until Apply; verification is a
// read-only audit result keyed to the current project signature.
let workbenchRepairDraft = null;
let workbenchVerification = null;
let workbenchNotice = '';
const panel = () => project.panels.find(p => p.id === selected) || project.panels[0];
function warningsHtml(list){
  const items = list.map(w => '<p class="warning">' + escapeHtml(w) + '</p>').join('');
  if (list.length <= 3) return items;
  return '<details class="audit-notes"><summary>' + list.length + ' source compatibility notes</summary>' + items + '</details>';
}
function rememberState(label,old){undoable(label,()=>{project=old.project;originalSource=old.originalSource;selected=old.selected;mode=old.mode;placing=false;persist();render();});}
function remember(label){rememberState(label,{project:structuredClone(project),originalSource,selected,mode});}
function persist() { const ok = save(KEY, project); if (!ok) toast('Storage full: export this project to keep your changes.'); return ok; }
function refreshRecoveryAction(){
  const button=$('#recoverBtn');
  if(!button)return null;
  const snapshot=readRecovery();
  button.hidden=!snapshot;
  return snapshot;
}
function recoveryWhen(iso){
  const date=new Date(iso);
  return Number.isFinite(date.getTime())?date.toLocaleString():'an earlier session';
}
function replaceProject(next,{reason='replacement',label='Project replaced',sourceInfo=null,success=''}={}){
  let previousRecoveryBytes;
  try{
    previousRecoveryBytes=readRecoveryBytes();
  }catch(error){
    toast('Could not read the existing recovery slot, so your current project was left unchanged. Export JSON or a portable archive before replacing it. '+(error?.message||''));
    return false;
  }
  let valid;
  try{
    valid=snapshotBeforeReplacement(project,next,{reason,sourceAttached:Boolean(originalSource)});
  }catch(error){
    toast('Could not save a recovery copy, so your current project was left unchanged. Export JSON or a portable archive before replacing it. '+(error?.message||''));
    return false;
  }
  const previous={project:structuredClone(project),originalSource,selected,mode,placing};
  project=valid;
  originalSource=sourceInfo||null;
  selected=project.panels[0].id;
  mode='edit';
  placing=false;
  if(!save(KEY,project)){
    project=previous.project;originalSource=previous.originalSource;selected=previous.selected;mode=previous.mode;placing=previous.placing;
    let rollbackOk=true;
    try{restoreRecoveryBytes(previousRecoveryBytes);}catch(error){rollbackOk=false;}
    render();refreshRecoveryAction();
    toast(rollbackOk
      ? 'The replacement could not be saved in this browser. Your existing draft is unchanged and the previous recovery slot was restored. Export it as JSON or a portable archive before trying again.'
      : 'The replacement could not be saved, and the previous recovery slot could not be restored. Your existing draft is still in this tab; export it now before reloading or replacing it.');
    return false;
  }
  rememberState(label,previous);
  render();
  refreshRecoveryAction();
  if(success)toast(success);
  return true;
}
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
function renderBehaviorEditor(){
  const box=$('#behaviorRules');if(!box)return;
  const rules=(project.behaviorRules||[]).filter(rule=>rule.panelId===panel().id);
  const options=selected=>'<option value="">No destination</option>'+project.panels.map(x=>`<option value="${escapeHtml(x.id)}"${x.id===selected?' selected':''}>${escapeHtml(x.title)}</option>`).join('');
  box.innerHTML=rules.map(rule=>`<fieldset class="behavior-rule-editor" data-rule="${escapeHtml(rule.id)}"><legend>${escapeHtml(rule.label)} · ${escapeHtml(rule.flag)}</legend><div class="grid2"><div class="field"><label>Flag name</label><input class="input" data-rule-flag maxlength="24" value="${escapeHtml(rule.flag)}"></div><div class="field"><label>Rule label</label><input class="input" data-rule-label maxlength="120" value="${escapeHtml(rule.label)}"></div></div><div class="grid2"><div class="field"><label>True path text</label><textarea class="textarea" data-rule-true-text maxlength="2000" rows="2">${escapeHtml(rule.ifTrue.text)}</textarea></div><div class="field"><label>True path destination</label><select data-rule-true-target>${options(rule.ifTrue.target)}</select></div></div><div class="grid2"><div class="field"><label>False path text</label><textarea class="textarea" data-rule-false-text maxlength="2000" rows="2">${escapeHtml(rule.ifFalse.text)}</textarea></div><div class="field"><label>False path destination</label><select data-rule-false-target>${options(rule.ifFalse.target)}</select></div></div><div class="row"><button class="btn danger" data-rule-remove type="button">Remove rule</button></div></fieldset>`).join('')||'<p class="muted" style="font-size:12px">No editorial behavior rules on this panel. Add one to preview two authored paths.</p>';
  box.querySelectorAll('[data-rule]').forEach(fieldset=>{
    const id=fieldset.dataset.rule;
    const update=patch=>{try{updateBehaviorRule(project,id,patch);persist();render();}catch(err){toast(err.message);renderBehaviorEditor();}};
    fieldset.querySelector('[data-rule-flag]').addEventListener('change',e=>update({flag:e.target.value}));
    fieldset.querySelector('[data-rule-label]').addEventListener('change',e=>update({label:e.target.value}));
    fieldset.querySelector('[data-rule-true-text]').addEventListener('change',e=>update({ifTrue:{...project.behaviorRules.find(r=>r.id===id).ifTrue,text:e.target.value}}));
    fieldset.querySelector('[data-rule-true-target]').addEventListener('change',e=>update({ifTrue:{...project.behaviorRules.find(r=>r.id===id).ifTrue,target:e.target.value}}));
    fieldset.querySelector('[data-rule-false-text]').addEventListener('change',e=>update({ifFalse:{...project.behaviorRules.find(r=>r.id===id).ifFalse,text:e.target.value}}));
    fieldset.querySelector('[data-rule-false-target]').addEventListener('change',e=>update({ifFalse:{...project.behaviorRules.find(r=>r.id===id).ifFalse,target:e.target.value}}));
    fieldset.querySelector('[data-rule-remove]').addEventListener('click',()=>{remember('Behavior rule removed');removeBehaviorRule(project,id);persist();render();toast('Behavior rule removed.');});
  });
}
const behaviorPreviewFlags={};
function updateBehaviorPreview(box,rule){
  const active=behaviorPreviewFlags[rule.flag]===true;
  box.querySelectorAll('.behavior-branch-preview > div').forEach(card=>{
    const selected=(card.dataset.branch==='true')===active;
    card.dataset.active=String(selected);
    if(selected)card.setAttribute('aria-current','true');else card.removeAttribute('aria-current');
  });
}
function renderBehaviorBlocks(section,panelId){
  const rules=(project.behaviorRules||[]).filter(rule=>rule.panelId===panelId);
  for(const rule of rules){
    const box=document.createElement('section');
    box.className='behavior-preview';
    box.setAttribute('aria-label','Editorial behavior: '+rule.label);
    const badge=document.createElement('small');badge.textContent='EDITORIAL RULE · '+rule.label;box.append(badge);
    const toggle=document.createElement('label');toggle.className='behavior-flag-toggle';
    const input=document.createElement('input');input.type='checkbox';input.checked=behaviorPreviewFlags[rule.flag]===true;
    input.addEventListener('change',()=>{behaviorPreviewFlags[rule.flag]=input.checked;updateBehaviorPreview(box,rule);});
    toggle.append(input,document.createTextNode(' '+rule.flag+' (preview flag)'));box.append(toggle);
    const grid=document.createElement('div');grid.className='behavior-branch-preview';
    for(const branchName of ['true','false']){
      const data=branchName==='true'?rule.ifTrue:rule.ifFalse;
      const card=document.createElement('div');card.dataset.branch=branchName;
      const strong=document.createElement('strong');strong.textContent=branchName==='true'?'True path':'False path';
      const text=document.createElement('p');text.textContent=data.text||'(No text on this path.)';
      card.append(strong,text);
      if(data.target){
        const button=document.createElement('button');button.type='button';button.className='btn secondary';button.textContent='Follow path';
        button.addEventListener('click',()=>{const target=document.getElementById('panel-'+data.target);if(target){playCue('jump');target.scrollIntoView({block:'start',behavior:reducedMotion()?'auto':'smooth'});}});
        card.append(button);
      }
      grid.append(card);
    }
    box.append(grid);section.append(box);updateBehaviorPreview(box,rule);
  }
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
  const hasSourceGraph=Array.isArray(project.compatibility?.sourceGraph?.passages)&&project.compatibility.sourceGraph.passages.length>0;
  const proofButton=$('#proofBtn');if(proofButton)proofButton.hidden=!hasSourceGraph;
  updateSelected();
  renderLinkEditor();
  renderBehaviorEditor();
  renderAudit();
  renderRestorationWorkbench();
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
  for (const x of panels) {
    const section = document.getElementById('panel-' + x.id);
    if (section) renderBehaviorBlocks(section, x.id);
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
let postcardSelection=0;
function postcardErrorText(error){
  return error?.code==='stale-edition'
    ? 'Stale edition: this postcard was written for different passage text or routes. It cannot be matched to the open project.'
    : error?.code==='missing-passage'
      ? 'This postcard points to a passage that is not in the open project.'
      : 'Malformed postcard: '+error.message;
}
$('#postcardFile').addEventListener('change',async e=>{
  const file=e.target.files[0];if(!file)return;
  const token=++postcardSelection;
  const status=$('#postcardStatus'),result=$('#postcardResult');
  result.replaceChildren();
  try{
    if(file.size>MAX_POSTCARD_BYTES)throw new PostcardError('malformed','Postcard is too large. The limit is '+MAX_POSTCARD_BYTES+' bytes.');
    const raw=await file.text();
    if(token!==postcardSelection)return;
    const card=parsePostcard(raw,project);
    status.textContent='Postcard matched this edition.';
    const section=document.createElement('section');
    const heading=document.createElement('h4');heading.textContent=card.passageTitle;
    const note=document.createElement('p');note.className='postcard-note';note.textContent=card.note;
    const jump=document.createElement('button');jump.type='button';jump.className='btn secondary';jump.textContent='Open passage';
    jump.addEventListener('click',()=>{
      let live;
      try{
        // Revalidate the exact imported bytes against the current project
        // before changing selection: the edition may have changed since the
        // match was displayed.
        live=parsePostcard(raw,project);
      }catch(error){
        result.replaceChildren();
        status.textContent=postcardErrorText(error);
        return;
      }
      selected=live.passageId;mode='edit';placing=false;render();
      const target=document.getElementById('panel-'+live.passageId);
      if(target)target.scrollIntoView({block:'start',behavior:reducedMotion()?'auto':'smooth'});
      $('#panelTitle')?.focus();
    });
    section.append(heading,note,jump);result.append(section);
  }catch(error){
    if(token!==postcardSelection)return;
    status.textContent=postcardErrorText(error);
  }finally{e.target.value='';}
});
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
$('#deleteBtn').addEventListener('click',()=>{if(project.panels.length===1)return;remember('Panel deleted');const index=project.panels.findIndex(p=>p.id===selected);project.panels.splice(index,1);project.panels.forEach(p=>{if(p.hotspot?.target===selected)p.hotspot=null;});project.behaviorRules=(project.behaviorRules||[]).filter(rule=>rule.panelId!==selected).map(rule=>({...rule,ifTrue:{...rule.ifTrue,target:rule.ifTrue.target===selected?'':rule.ifTrue.target},ifFalse:{...rule.ifFalse,target:rule.ifFalse.target===selected?'':rule.ifFalse.target}}));selected=project.panels[Math.max(0,index-1)].id;persist();render();});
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
$('#addBehaviorRuleBtn').addEventListener('click',()=>{
  const p=panel();
  const id='rule-'+Math.random().toString(36).slice(2,9);
  const flag='flag'+Math.random().toString(36).slice(2,6);
  try{
    addBehaviorRule(project,p.id,{id,flag,label:'New boolean rule',ifTrue:{text:'The true path.',target:''},ifFalse:{text:'The false path.',target:''}});
    persist();render();toast('Editorial behavior rule added. Toggle the preview flag to test both paths.');
  }catch(err){toast(err.message);}
});
$('#upBtn').addEventListener('click',()=>move(-1));$('#downBtn').addEventListener('click',()=>move(1));
$('#modeBtn').addEventListener('click',()=>{mode=mode==='edit'?'read':'edit';placing=false;playCue(mode==='read'?'open':'close');render();});
let mapOpen=false;
$('#mapBtn').addEventListener('click',()=>{mapOpen=!mapOpen;renderStoryMap();});
function endingPathBlock(route){
  const section=document.createElement('section');section.className='ending-path';
  const heading=document.createElement('h4');heading.textContent=route.title;section.append(heading);
  const list=document.createElement('ol');
  for(const step of route.path.steps){
    const item=document.createElement('li');
    item.textContent=step.fromTitle+' —'+step.label+(step.kind==='hotspot'?' (hotspot)':'')+'→ '+step.toTitle;
    list.append(item);
  }
  section.append(list);
  return section;
}
function renderEndingComparison(moveFocus){
  const result=$('#endingRouteResult');if(!result)return;
  result.replaceChildren();
  const data=compareEndingRoutes(project,$('#endingA').value,$('#endingB').value);
  const add=(text,className)=>{const p=document.createElement('p');p.textContent=text;if(className)p.className=className;result.append(p);};
  if(data.state==='empty')add('No passages yet. Import a story to compare ending routes.');
  else if(data.state==='insufficient'){
    const title=data.endings[0]?.title;
    add(title?'Only one ending: “'+title+'”. Add another passage with no choices or hotspot to compare routes.':'No endings yet. A passage with no choices or hotspot is an ending.');
  }else if(data.state==='same')add('Choose two different endings to compare.');
  else if(data.state==='select')add('Choose two endings.');
  else if(data.state==='invalid')add('Those endings are no longer in the project. Choose again.');
  else if(data.state==='unavailable'){
    const missing=[!data.a.path?data.a.title:null,!data.b.path?data.b.title:null].filter(Boolean);
    add('No explicit path from the opening to '+missing.join(' or ')+'.');
    if(data.a.path)result.append(endingPathBlock(data.a));
    if(data.b.path)result.append(endingPathBlock(data.b));
    add('No shared route to compare.');
  }else{
    add('Last shared passage: '+data.shared.title,'ending-shared');
    const aStep=data.split.a,bStep=data.split.b;
    add('Split at '+data.split.fromTitle+': '+data.a.title+' takes “'+(aStep?.label||'ending')+'” → '+(aStep?.toTitle||data.a.title)+'; '+data.b.title+' takes “'+(bStep?.label||'ending')+'” → '+(bStep?.toTitle||data.b.title)+'.','ending-split');
    result.append(endingPathBlock(data.a),endingPathBlock(data.b));
  }
  if(moveFocus)result.focus();
  const host=$('#endingRoutes');if(host)host.dataset.rendered='true';
}
function renderEndingRoutes(){
  const host=$('#endingRoutes');if(!host)return;
  const aSelect=$('#endingA'),bSelect=$('#endingB'),button=$('#compareEndings');
  const data=endingRouteData(project);
  const previousA=aSelect.value,previousB=bSelect.value;
  const signature=JSON.stringify(project.panels.map(panel=>[panel.id,panel.title,(panel.links||[]).map(link=>[link.label,link.target]),panel.hotspot?[panel.hotspot.label,panel.hotspot.target]:null]));
  if(host.dataset.signature!==signature){
    aSelect.replaceChildren();bSelect.replaceChildren();
    for(const ending of data.endings){
      for(const select of [aSelect,bSelect]){
        const option=document.createElement('option');
        option.value=ending.id;
        option.textContent=ending.title+(ending.unreachable?' (unreachable)':'');
        select.append(option);
      }
    }
    host.dataset.signature=signature;
    host.dataset.rendered='false';
  }
  if(data.endings.some(ending=>ending.id===previousA))aSelect.value=previousA;
  else if(data.endings[0])aSelect.value=data.endings[0].id;
  if(data.endings.some(ending=>ending.id===previousB))bSelect.value=previousB;
  else if(data.endings[1])bSelect.value=data.endings[1].id;
  const canCompare=data.endings.length>=2;
  aSelect.disabled=!canCompare;bSelect.disabled=!canCompare;button.disabled=!canCompare;
  if(host.dataset.rendered!=='true'||!$('#endingRouteResult').children.length)renderEndingComparison(false);
}
$('#compareEndings').addEventListener('click',()=>renderEndingComparison(true));
$('#endingA').addEventListener('change',()=>renderEndingComparison(false));
$('#endingB').addEventListener('change',()=>renderEndingComparison(false));
const NODE_W=132,NODE_H=44,ROW_H=74,COL_W=150,PAD=14;
function renderStoryMap(){
  const section=$('#storyMap');if(!section)return;
  section.hidden=!mapOpen;
  $('#mapBtn').textContent=mapOpen?'Hide route map':'Route map';
  if(!mapOpen)return;
  renderEndingRoutes();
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
$('#importFile').addEventListener('change',async e=>{try{const file=e.target.files[0];if(!file)return;if(file.size>14*1024*1024)throw new Error('Comic files must be smaller than 14 MB.');const candidate=validateProject(JSON.parse(await file.text()));replaceProject(candidate,{reason:'JSON import',label:'Comic imported',sourceInfo:null,success:'Comic imported. Original source must be reattached for a complete portable archive.'});}catch(err){toast('Import failed: '+err.message);}e.target.value='';});
$('#resetBtn').addEventListener('click',()=>{
  if(!originalSource&&isCanonicalDemo(project)){toast('Already showing the demo. No replacement was made.');return;}
  replaceProject(validateProject(demo),{reason:'Restore demo',label:'Demo restored',sourceInfo:null,success:'Demo restored.'});
});
$('#recoverBtn').addEventListener('click',()=>{
  const snapshot=readRecovery();
  if(!snapshot){refreshRecoveryAction();toast('No valid recovery snapshot is available.');return;}
  const sourceNote=snapshot.sourceAttached?' A source file was attached when this snapshot was made; its bytes were not stored and must be reattached for archive exports.':'';
  if(!window.confirm(`Recover "${snapshot.project.title}" saved ${recoveryWhen(snapshot.savedAt)} before ${snapshot.reason}?\n\nYour current project will be placed in the recovery slot so you can switch back.${sourceNote}`))return;
  let currentValid;
  try{currentValid=validateProject(project);}catch(error){toast('Your current project is not valid, so recovery was not attempted. Export it before continuing.');return;}
  const previous={project:structuredClone(currentValid),originalSource,selected,mode,placing};
  let previousRecoveryBytes;
  try{previousRecoveryBytes=readRecoveryBytes();}
  catch(error){toast('Could not read the existing recovery slot. Your current project is unchanged. Export it before trying again. '+(error?.message||''));return;}
  let restored;
  try{restored=restoreRecoverySnapshot(currentValid,snapshot,{currentSourceAttached:Boolean(originalSource)});}
  catch(error){toast('Could not update the recovery slot. Your current project is unchanged. Export it before trying again. '+(error?.message||''));return;}
  project=restored;originalSource=null;selected=project.panels[0].id;mode='edit';placing=false;
  if(!save(KEY,project)){
    project=previous.project;originalSource=previous.originalSource;selected=previous.selected;mode=previous.mode;placing=previous.placing;
    let rollbackOk=true;
    try{restoreRecoveryBytes(previousRecoveryBytes);}catch(error){rollbackOk=false;}
    render();refreshRecoveryAction();
    toast(rollbackOk
      ? 'The recovered project could not be saved in this browser. Your existing draft is unchanged and the previous recovery slot was restored. Export it before trying again.'
      : 'The recovered project could not be saved, and the previous recovery slot could not be restored. Your existing draft is still in this tab; export it now before reloading.');
    return;
  }
  rememberState('Previous project recovered',previous);
  render();refreshRecoveryAction();
  toast('Previous project recovered. Your current draft is now in the recovery slot. '+(snapshot.sourceAttached?'The original source bytes were not stored; reattach the source file for archive exports.':''));
});
render();
refreshRecoveryAction();

// Revive text-based hypermedia card stacks with :: card headings and [[target]] links.
$('#legacyFile').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>128*1024)throw new Error('Please use a text file under 128 KB.');const sourceText=await file.text();const parsed=parseLegacyScript(sourceText);const sourceInfo={name:file.name,mime:file.type||'text/plain',content:sourceText};if(parsed.compatibility&&globalThis.crypto?.subtle){try{const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(sourceText));parsed.compatibility.sourceSha256=[...new Uint8Array(d)].map(b=>b.toString(16).padStart(2,'0')).join('');}catch{}}replaceProject(parsed,{reason:'card-stack import',label:'Legacy story imported',sourceInfo,success:'Legacy card stack revived as a webtoon.'});}catch(err){toast('Legacy import: '+err.message);}finally{e.target.value='';}});
$('#addCreatureBtn').addEventListener('click',()=>{if(project.panels.length>=MAX_PANELS)return toast(`Resource guard: maximum ${MAX_PANELS} panels.`);const creature=bestiary.find(c=>c.id===$('#creatureTemplate').value);if(!creature)return;const newId='lore-'+Math.random().toString(36).slice(2,9);const previous=panel();project.panels.push({id:newId,title:creature.tag+' — '+creature.name,text:`${creature.lore} ${creature.mechanic}`.slice(0,320),image:'assets/echo.svg',effect:'flicker',hotspot:null});if(!previous.hotspot)previous.hotspot={x:74,y:25,label:'Meet '+creature.name,target:newId};selected=newId;persist();render();toast('Encounter added; edit it into your own story.');});
$('#exportHtmlBtn').addEventListener('click',async()=>{try{await busy('legacy-export',$('#reader'),()=>exportStandalone(project));toast('Offline interactive reader exported.');playCue('export');}catch(err){toast('HTML export failed: '+err.message);}});
$('#exportBagBtn').addEventListener('click',async()=>{
 try{
  await busy('portable-archive',$('#reader'),async()=>{
   const includeOriginal=originalSource?window.confirm('Include the original source file in this portable archive?\n\nOnly include it if you have permission to store and share it. The file is kept as inert bytes and is never executed.\n\nOK includes the source; Cancel exports without it.'):false;
   const readerHtml=await buildStandaloneHtml(project);
   const result=await createPortableArchive({project,originalSource,readerHtml,includeOriginal,rightsNote:includeOriginal?'User confirmed permission to include the inert original source.':''});
   const safeName=(project.title||'story').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,50)||'story';
   const blob=new Blob([result.archive],{type:'application/x-tar'}),url=URL.createObjectURL(blob),a=document.createElement('a');
   a.href=url;a.download='panelmancer-'+safeName+'-portable.tar';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
   toast('Portable archive created: '+result.payloadFiles+' payload files, '+result.payloadBytes+' bytes. '+(result.includeOriginal?'Inert original source included.':'Original source not included; see archive notice.'));
   playCue('export');
  });
 }catch(error){toast('Portable archive failed: '+error.message);}
});
let pendingArchive=null;
let archiveSelection=0;
function discardArchivePreview(){
  archiveSelection++;
  pendingArchive=null;
  const status=$('#archivePreviewStatus');
  if(status)status.hidden=true;
  const error=$('#archivePreviewError');
  if(error){error.hidden=true;error.textContent='';}
  const dialog=$('#archivePreview');
  if(dialog?.open)dialog.close();
}
function showArchivePreview(result){
  pendingArchive=result;
  const dialog=$('#archivePreview');
  const summary=$('#archivePreviewSummary');
  const facts=$('#archivePreviewFacts');
  const error=$('#archivePreviewError');
  if(error){error.hidden=true;error.textContent='';}
  const status=$('#archivePreviewStatus');
  if(status)status.hidden=true;
  const openButton=$('#archiveOpenBtn');
  if(openButton)openButton.disabled=false;
  if(summary)summary.textContent=result.project.title;
  if(facts){
    facts.replaceChildren();
    const items=[
      'Passages: '+result.project.panels.length,
      'Payload files: '+result.payloadFiles,
      'Archive size: '+result.archiveBytes.toLocaleString()+' bytes',
      'Inert original source: '+(result.originalSource?'included':'not included'),
      'Integrity: verified'
    ];
    for(const text of items){const li=document.createElement('li');li.textContent=text;facts.append(li);}
  }
  if(dialog&&!dialog.open)dialog.showModal();
  $('#archiveOpenBtn')?.focus();
}
$('#archiveFile').addEventListener('change',async e=>{
 const file=e.target.files[0];if(!file)return;
 const token=++archiveSelection;
 pendingArchive=null;
 const dialog=$('#archivePreview');
 const status=$('#archivePreviewStatus');
 if(dialog?.open){
  if(status){status.textContent='Checking archive…';status.hidden=false;}
  const openButton=$('#archiveOpenBtn');
  if(openButton)openButton.disabled=true;
  const error=$('#archivePreviewError');
  if(error){error.hidden=true;error.textContent='';}
 }
 try{
  if(file.size>MAX_ARCHIVE_BYTES)throw new Error('Archive exceeds the 50 MB import limit. Nothing was imported.');
  const result=await readPortableArchive(new Uint8Array(await file.arrayBuffer()));
  if(token!==archiveSelection)return;
  showArchivePreview(result);
 }catch(error){
  if(token!==archiveSelection)return;
  discardArchivePreview();
  toast('Archive import failed: '+error.message+' Your current project is unchanged.');
 }
 finally{e.target.value='';}
});
$('#archiveOpenBtn').addEventListener('click',()=>{
  if(!pendingArchive)return;
  const pending=pendingArchive;
  const error=$('#archivePreviewError');
  try{
    const opened=replaceProject(pending.project,{reason:'portable archive import',label:'Portable archive imported',sourceInfo:pending.originalSource,success:`Portable archive reopened: ${pending.project.panels.length} passages${pending.originalSource?', inert original source reattached':''}. Integrity verified.`});
    if(opened){
      archiveSelection++;
      pendingArchive=null;
      $('#archivePreview').close();
    }else if(error){
      error.textContent='The archive could not be opened. Your current project is unchanged. Free browser storage or export your current project, then try again.';
      error.hidden=false;
    }
  }catch(err){
    if(error){error.textContent='The archive could not be opened: '+err.message+' Your current project is unchanged.';error.hidden=false;}
  }
});
$('#archiveCancelBtn').addEventListener('click',()=>{discardArchivePreview();});
$('#archivePreview').addEventListener('cancel',event=>{event.preventDefault();discardArchivePreview();});
$('#archivePreview').addEventListener('close',()=>{
  const dialog=$('#archivePreview');
  if(dialog&&!dialog.open)document.querySelector('label[for="archiveFile"]')?.focus();
});


function renderRestorationWorkbench(){
  const host=$('#restorationWorkbench');
  if(!host)return;
  const status=workbenchStatus(project,workbenchVerification);
  const destinations=importedDestinations(project);
  // A selection is only a draft. If its row or destination disappeared after
  // an edit elsewhere, reset it and explain at field level on the next render.
  if(workbenchRepairDraft){
    const row=status.unresolved.find(item=>item.key===workbenchRepairDraft.key);
    if(!row)workbenchRepairDraft=null;
    else if(workbenchRepairDraft.selected&&!destinations.some(item=>item.id===workbenchRepairDraft.selected)){
      workbenchRepairDraft={key:row.key,selected:'',error:'That destination is no longer in the imported story. Choose another passage.'};
    }
  }
  const statusText=!status.hasSource?'No source'
    :status.unresolved.length?status.unresolved.length+' source gap'+(status.unresolved.length===1?'':'s')
    :status.report.broken.length?status.report.broken.length+' route issue'+(status.report.broken.length===1?'':'s')
    :status.fresh?(status.clean?'Verified':'Review')
    :status.repaired.length?'Check repair':'Ready to verify';
  const steps=[
    {label:'Inspect',state:status.hasSource?'done':'current',detail:status.hasSource?status.sourcePassageCount+' source passages · '+status.sourceLiteralLinks+' literal links · '+status.scope.length+' unverified scope':'No imported source snapshot'},
    {label:'Repair',state:!status.hasSource?'pending':(status.unresolved.length||status.report.broken.length)?'current':'done',detail:!status.hasSource?'Import a source first':status.unresolved.length?status.unresolved.length+' unresolved imported literal link'+(status.unresolved.length===1?'':'s'):status.repaired.length?status.repaired.length+' source repair'+(status.repaired.length===1?'':'s')+' recorded':'No unresolved imported literal links'},
    {label:'Verify',state:!status.hasSource?'pending':(status.unresolved.length||status.report.broken.length)?'blocked':status.fresh?(status.clean?'done':'current'):'current',detail:!status.hasSource?'Waiting for a source':(status.unresolved.length||status.report.broken.length)?'Repair unresolved routes first':status.fresh?(status.clean?'Reachability and audit checked':'Check found items to review'):'Not checked yet'}
  ];
  let primaryLabel='',primaryAction='';
  if(!status.hasSource){primaryLabel='Import Twine 1 source';primaryAction='import';}
  else if(status.unresolved.length){primaryLabel=status.unresolved.length===1?'Repair the source gap':'Repair next source gap';primaryAction='repair';}
  else if(status.report.broken.length){primaryLabel='Review route issues';primaryAction='routes';}
  else if(!status.fresh){primaryLabel='Verify restoration';primaryAction='verify';}
  else{primaryLabel='Download audit';primaryAction='download';}
  const stepHtml=steps.map((step,index)=>'<li class="workbench-step" data-state="'+step.state+'"'+(step.state==='current'?' aria-current="step"':'')+'><span class="workbench-step-number" aria-hidden="true">'+(index+1)+'</span><span class="workbench-step-copy"><strong>'+step.label+'</strong><small>'+escapeHtml(step.detail)+'</small></span></li>').join('');
  let body='';
  if(!status.hasSource){
    body='<div class="workbench-empty"><strong>No imported source is attached to this project.</strong><p>Import Twine 1, Twee 3 or Twine 2 to inspect literal links, repair source gaps and verify the result. Older saved imports may not carry a source snapshot; re-import the original file to restore provenance. All editor and export controls remain available.</p></div>';
  }else{
    const scopeHtml=status.scope.length
      ?'<details class="workbench-scope"'+(status.scope.length<=4?' open':'')+'><summary>Unverified source scope ('+status.scope.length+')</summary><ul class="workbench-scope-list">'+status.scope.map(row=>'<li><strong>'+escapeHtml(row.passage)+'</strong> · '+(row.status==='macro-not-executed'?'Macro not executed':'Unknown dynamic')+': '+escapeHtml(row.limitation)+'</li>').join('')+'</ul></details>'
      :'<p class="muted" style="font-size:12px">No macro or dynamic scope was recorded in this source.</p>';
    const inspect='<section class="workbench-panel" aria-labelledby="workbenchInspectHeading"><h3 id="workbenchInspectHeading">1 · Inspect</h3><dl class="workbench-facts"><dt>Format</dt><dd>'+escapeHtml(project.compatibility?.format||'Imported source')+'</dd><dt>Provenance</dt><dd>'+escapeHtml(project.provenance||'Not recorded')+'</dd><dt>Source graph</dt><dd>'+status.sourcePassageCount+' passages · '+status.sourceLiteralLinks+' literal links</dd></dl>'+scopeHtml+'<div class="workbench-actions"><button class="btn ghost" type="button" id="workbenchProofBtn">Open Restoration proof</button></div></section>';
    let repairRows='';
    for(const row of status.unresolved){
      const open=workbenchRepairDraft?.key===row.key;
      const selected=open?destinations.find(item=>item.id===workbenchRepairDraft.selected):null;
      const error=open?workbenchRepairDraft.error:'';
      const options=destinations.filter(item=>item.id!==row.panelId).map(item=>'<option value="'+escapeHtml(item.id)+'"'+(selected?.id===item.id?' selected':'')+'>'+escapeHtml(item.title)+'</option>').join('');
      const form=open?'<div class="workbench-repair-form" id="workbenchRepairForm" role="group" aria-labelledby="workbenchRepairTitle"><p id="workbenchRepairTitle" style="margin:0;font-size:12px"><strong>Repair this source gap</strong></p><dl class="workbench-diff"><div><dt>From passage</dt><dd>'+escapeHtml(row.passage)+'</dd></div><div><dt>Original destination</dt><dd>'+escapeHtml(row.originalTarget)+' (missing in source)</dd></div><div><dt>Choice</dt><dd>'+escapeHtml(row.choice)+'</dd></div></dl><div class="field"><label for="workbenchRepairTarget">Replacement destination</label><select id="workbenchRepairTarget" aria-describedby="workbenchRepairHelp workbenchBeforeAfter'+(error?' workbenchRepairError':'')+'"'+(error?' aria-invalid="true"':'')+'><option value="">Choose an imported passage</option>'+options+'</select><small class="muted" id="workbenchRepairHelp">Only passages imported from this source are listed. The original destination is kept.</small></div><div class="workbench-before-after" id="workbenchBeforeAfter" aria-live="polite"><p><strong>Before:</strong> '+escapeHtml(row.choice)+' → '+escapeHtml(row.originalTarget)+' (missing)</p><p><strong>After:</strong> <span id="workbenchAfter">'+escapeHtml(row.choice)+' → '+escapeHtml(selected?selected.title:'choose a destination')+'</span></p></div>'+(error?'<p class="workbench-error" id="workbenchRepairError" role="alert">'+escapeHtml(error)+'</p>':'')+'<div class="row"><button class="btn secondary" id="workbenchApplyBtn" type="button">Apply repair</button><button class="btn ghost" id="workbenchCancelBtn" type="button">Cancel</button></div></div>':'';
      repairRows+='<li class="workbench-repair-row"><div class="workbench-repair-summary"><strong>'+escapeHtml(row.passage)+'</strong><span>Choice: “'+escapeHtml(row.choice)+'”</span><span>Original destination: '+escapeHtml(row.originalTarget)+' (missing in source)</span></div><div><button class="btn secondary" type="button" data-workbench-repair="'+escapeHtml(row.key)+'" aria-expanded="'+open+'" aria-controls="workbenchRepairForm">Repair</button></div>'+form+'</li>';
    }
    for(const row of status.repaired){
      repairRows+='<li class="workbench-repair-row"><div class="workbench-repair-summary"><strong>'+escapeHtml(row.passage)+'</strong><span>Choice: “'+escapeHtml(row.choice)+'”</span><span>Before: '+escapeHtml(row.choice)+' → '+escapeHtml(row.originalTarget)+' (missing)</span><span>After: '+escapeHtml(row.choice)+' → '+escapeHtml(row.replacementTitle)+'</span></div><div class="row"><button class="btn ghost" type="button" data-workbench-restore="'+escapeHtml(row.key)+'">Restore original</button><button class="btn ghost" type="button" data-workbench-open="'+escapeHtml(row.panelId)+'">Open passage</button></div></li>';
    }
    const repairBody=repairRows?'<ul class="workbench-repair-list">'+repairRows+'</ul>':'<p class="workbench-complete">No unresolved imported literal links. The supported source graph is complete.</p>';
    const repairSection='<section class="workbench-panel" aria-labelledby="workbenchRepairHeading"><h3 id="workbenchRepairHeading">2 · Repair</h3><p class="muted" style="font-size:12px">Only unresolved imported literal links are listed. Apply saves the repair; the original destination stays in the source and repair record.</p>'+repairBody+'</section>';
    const verification=status.fresh?workbenchVerification:null;
    const audit=verification?.audit||null;
    const counts=audit?.counts||{};
    const verifyStatus=!status.fresh
      ?'Run Verify to recompute reachability and the release audit.'
      :'Reachability: '+status.report.passageCount+' passages · '+status.report.broken.length+' broken links · '+status.report.unreachable.length+' unreachable · '+status.report.endings.length+' endings.';
    const verifyFacts=status.fresh&&audit?'<ul class="workbench-verify-facts"><li>Verified literal links: '+(counts.preserved||0)+' preserved · '+(counts.repaired||0)+' repaired · '+(counts['source-gap']||0)+' source gaps · '+(counts.broken||0)+' broken.</li><li>Round-trip: '+(audit.roundTripAvailable?((counts.roundTripChanged||0)?'changes: '+counts.roundTripChanged:'matches the edited graph'):'unavailable')+'.</li>'+(audit.newlyReachable?.length?'<li>Newly reachable: '+audit.newlyReachable.map(escapeHtml).join(', ')+'.</li>':'')+'</ul>':'';
    const verifyError=verification?.reimportError?'<p class="warning">Twee re-import unavailable: '+escapeHtml(verification.reimportError)+' Source and current routes are still compared.</p>':'';
    const openButtons=status.repaired.map(row=>'<button class="btn ghost" type="button" data-workbench-open="'+escapeHtml(row.panelId)+'">Open '+escapeHtml(row.passage)+'</button>').join('');
    const verifySection='<section class="workbench-panel" aria-labelledby="workbenchVerifyHeading"><h3 id="workbenchVerifyHeading">3 · Verify</h3><p id="workbenchVerifyStatus" tabindex="-1" role="status" aria-live="polite" style="font-size:12px">'+escapeHtml(verifyStatus)+'</p>'+verifyFacts+verifyError+'<div class="workbench-actions"><button class="btn secondary" type="button" id="workbenchVerifyBtn">'+(status.fresh?'Verify again':'Verify restoration')+'</button><button class="btn ghost" type="button" id="workbenchDownloadAudit">Download audit (CSV)</button><button class="btn ghost" type="button" id="workbenchExportTwee" title="Download editable Twee 3 source, the app source-format export">Export Twee 3</button>'+openButtons+'</div></section>';
    body=inspect+repairSection+verifySection;
  }
  host.innerHTML='<div class="between workbench-head"><h2 class="display" id="workbenchHeading" style="font-size:18px;margin:0">Restoration workbench</h2><span class="pill" id="workbenchStatus">'+escapeHtml(statusText)+'</span></div><p class="muted workbench-lede" id="workbenchSummary">Inspect → Repair → Verify. Nothing changes until you choose Apply.</p>'+(workbenchNotice?'<p class="workbench-notice" role="status">'+escapeHtml(workbenchNotice)+'</p>':'')+'<ol class="workbench-steps" id="workbenchSteps">'+stepHtml+'</ol><div class="workbench-primary"><button class="btn secondary" type="button" id="workbenchPrimaryBtn">'+escapeHtml(primaryLabel)+'</button></div><div id="workbenchBody">'+body+'</div>';
  $('#workbenchPrimaryBtn')?.addEventListener('click',()=>{
    if(primaryAction==='import'){$('#twineFile')?.click();return;}
    if(primaryAction==='repair'){
      const row=status.unresolved[0];
      if(row){workbenchRepairDraft={key:row.key,selected:'',error:''};workbenchNotice='';renderRestorationWorkbench();focusWorkbench('#workbenchRepairTarget');}
      return;
    }
    if(primaryAction==='routes'){openRouteIssues();return;}
    if(primaryAction==='verify'){verifyWorkbench({announce:true,focus:true});return;}
    if(primaryAction==='download'){downloadWorkbenchAudit();}
  });
  $('#workbenchProofBtn')?.addEventListener('click',showRestorationProof);
  host.querySelectorAll('[data-workbench-repair]').forEach(button=>button.addEventListener('click',()=>{
    workbenchRepairDraft={key:button.dataset.workbenchRepair,selected:'',error:''};
    workbenchNotice='';
    renderRestorationWorkbench();
    focusWorkbench('#workbenchRepairTarget');
  }));
  host.querySelectorAll('[data-workbench-restore]').forEach(button=>button.addEventListener('click',()=>{
    const row=repairedSourceRows(project).find(item=>item.key===button.dataset.workbenchRestore);
    if(!row)return;
    try{
      remember('Link restored');
      restoreLink(project,row.panelId,row.linkIndex);
      workbenchRepairDraft=null;
      workbenchNotice='';
      persist();
      verifyWorkbench();
      toast('Original missing target restored.');
      focusWorkbench('[data-workbench-repair="'+CSS.escape(row.key)+'"]');
    }catch(error){toast(error.message);}
  }));
  host.querySelectorAll('[data-workbench-open]').forEach(button=>button.addEventListener('click',()=>openWorkbenchPassage(button.dataset.workbenchOpen)));
  $('#workbenchVerifyBtn')?.addEventListener('click',()=>verifyWorkbench({announce:true,focus:true}));
  $('#workbenchDownloadAudit')?.addEventListener('click',downloadWorkbenchAudit);
  $('#workbenchExportTwee')?.addEventListener('click',()=>$('#exportTweeBtn')?.click());
  const target=$('#workbenchRepairTarget');
  target?.addEventListener('change',()=>{
    if(!workbenchRepairDraft)return;
    workbenchRepairDraft.selected=target.value;
    workbenchRepairDraft.error='';
    target.removeAttribute('aria-invalid');
    const row=status.unresolved.find(item=>item.key===workbenchRepairDraft.key);
    const destination=destinations.find(item=>item.id===target.value);
    const after=$('#workbenchAfter');
    if(after&&row)after.textContent=row.choice+' → '+(destination?destination.title:'choose a destination');
  });
  $('#workbenchCancelBtn')?.addEventListener('click',()=>{
    const key=workbenchRepairDraft?.key;
    workbenchRepairDraft=null;
    renderRestorationWorkbench();
    if(key)focusWorkbench('[data-workbench-repair="'+CSS.escape(key)+'"]');
  });
  $('#workbenchApplyBtn')?.addEventListener('click',()=>{
    const draft=workbenchRepairDraft;
    const candidate=unresolvedSourceRepairs(project).find(row=>row.key===draft?.key);
    const result=validateRepair(project,candidate,draft?.selected);
    if(!result.ok){
      if(result.stale&&!candidate){
        workbenchRepairDraft=null;
        workbenchNotice=result.message;
        renderRestorationWorkbench();
        focusWorkbench('#workbenchPrimaryBtn');
      }else{
        workbenchRepairDraft={key:draft.key,selected:'',error:result.message};
        renderRestorationWorkbench();
        focusWorkbench('#workbenchRepairTarget');
      }
      return;
    }
    try{
      remember('Link repaired');
      repairLink(project,result.candidate.panelId,result.candidate.linkIndex,result.destination.id);
      workbenchRepairDraft=null;
      workbenchNotice='';
      persist();
      verifyWorkbench();
      toast('Link repaired. Undo restores the original.');
      focusWorkbench('#workbenchVerifyStatus');
    }catch(error){
      workbenchRepairDraft={key:draft.key,selected:'',error:error.message};
      renderRestorationWorkbench();
      focusWorkbench('#workbenchRepairTarget');
    }
  });
}
function focusWorkbench(target){
  requestAnimationFrame(()=>{
    const el=typeof target==='string'?document.querySelector(target):target;
    if(!el)return;
    el.focus?.({preventScroll:true});
    el.scrollIntoView?.({block:'nearest',behavior:reducedMotion()?'auto':'smooth'});
  });
}
function openWorkbenchPassage(panelId){
  const target=project.panels.find(item=>item.id===panelId);
  if(!target)return;
  selected=target.id;
  mode='edit';
  placing=false;
  render();
  const source=$('#sourceView');
  if(source&&!source.hidden){
    source.open=true;
    source.querySelector('summary')?.focus({preventScroll:true});
    source.scrollIntoView({block:'center',behavior:reducedMotion()?'auto':'smooth'});
  }else{
    $('#panelTitle')?.focus();
  }
}
function currentReleaseAudit(){
  let reimported=null,reimportError=null;
  try{reimported=reimportProject(project);}catch(error){reimportError=error.message;}
  try{return {audit:buildReleaseAudit(project,reimported),reimportError};}
  catch(error){return {audit:null,reimportError:error.message};}
}
function releaseAuditFilename(){
  return 'panelmancer-release-audit-'+((project.title||'story').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,50)||'story')+'.csv';
}
function downloadReleaseAudit(audit){
  try{
    if(!audit)throw new Error('No release audit is available.');
    download(releaseAuditFilename(),releaseAuditCsv(audit),'text/csv;charset=utf-8');
    toast('Release audit downloaded: '+audit.rows.length+' rows.');
  }catch(error){toast('Release audit export failed: '+error.message);}
}
function downloadWorkbenchAudit(){
  const status=workbenchStatus(project,workbenchVerification);
  let audit=status.fresh&&workbenchVerification?.audit?workbenchVerification.audit:null;
  if(!audit)audit=currentReleaseAudit().audit;
  downloadReleaseAudit(audit);
}
function verifyWorkbench({announce=false,focus=false}={}){
  const result=currentReleaseAudit();
  workbenchVerification={signature:workbenchSignature(project),audit:result.audit,reimportError:result.reimportError};
  if(announce)toast(result.audit?'Restoration verified: reachability and release audit updated.':'Verification could not build a release audit.');
  render();
  if(focus)focusWorkbench('#workbenchVerifyStatus');
}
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
  document.getElementById('showRouteIssues')?.addEventListener('click',()=>{openRouteIssues();});
}
function proofBadge(status){
  const span=document.createElement('span');
  span.className='proof-status '+status;
  span.textContent=status;
  return span;
}
function renderProof(body,proof,reimportError){
  body.replaceChildren();
  if(!proof.hasSource){
    const empty=document.createElement('div');
    empty.className='proof-empty';
    empty.textContent='No source snapshot is stored for this project. Import a Twine 1, Twee 3 or Twine 2 source (or reopen a portable archive) to build a source ↔ restored ↔ re-imported proof. Original editor projects have no source to compare.';
    body.append(empty);
    return;
  }
  const attribution=document.createElement('section');
  attribution.className='proof-attribution';
  const addLine=(labelText,value)=>{const p=document.createElement('p');p.style.margin='4px 0';const strong=document.createElement('strong');strong.textContent=labelText+' ';p.append(strong,document.createTextNode(value));attribution.append(p);};
  addLine('Format:',proof.attribution.format);
  addLine('Provenance:',proof.attribution.provenance);
  if(proof.attribution.sourceSha256)addLine('Source SHA-256:',proof.attribution.sourceSha256);
  addLine('Source records:',String(proof.attribution.records??'not recorded'));
  if(proof.attribution.excludedPassages)addLine('Excluded source passages:',String(proof.attribution.excludedPassages));
  const notes=document.createElement('details');
  const notesSummary=document.createElement('summary');notesSummary.textContent='Source notes and credits';
  const notesText=document.createElement('pre');notesText.textContent=proof.attribution.sourceNotes||'No source notes were recorded.';
  notes.append(notesSummary,notesText);attribution.append(notes);body.append(attribution);
  const summary=document.createElement('div');summary.className='proof-summary';
  const counts=proof.counts;
  for(const [labelText,value] of [['Preserved',counts.preserved],['Edited',counts.edited],['Unresolved',counts.unresolved],['Added',counts.added],['Missing',counts.missing],['Round-trip changes',counts.roundTripChanges],['Source links',counts.sourceEdges]]){
    const span=document.createElement('span');span.textContent=labelText+': '+value;summary.append(span);
  }
  body.append(summary);
  if(reimportError){
    const warning=document.createElement('p');warning.className='warning';warning.textContent='Re-import check unavailable: '+reimportError+' Source and restored states are still compared.';body.append(warning);
  }else if(!proof.roundTripAvailable){
    const warning=document.createElement('p');warning.className='warning';warning.textContent='Re-import check unavailable. Source and restored states are still compared.';body.append(warning);
  }
  const controls=document.createElement('div');controls.className='proof-controls';
  const label=document.createElement('label');label.textContent='Show ';
  const select=document.createElement('select');select.id='proofFilter';
  for(const [value,text] of [['all','All passages'],['preserved','Preserved'],['edited','Edited'],['unresolved','Unresolved'],['added','Added'],['missing','Missing'],['roundtrip','Round-trip changes']]){
    const option=document.createElement('option');option.value=value;option.textContent=text;select.append(option);
  }
  label.append(select);controls.append(label);body.append(controls);
  const list=document.createElement('div');body.append(list);
  const renderList=()=>{
    list.replaceChildren();
    const filter=select.value;
    const shown=proof.passages.filter(passage=>filter==='all'?true:filter==='roundtrip'?passage.roundTripStatus==='changed':passage.status===filter);
    if(!shown.length){
      const empty=document.createElement('p');empty.className='proof-empty';empty.textContent='No passages match this filter.';list.append(empty);return;
    }
    for(const passage of shown){
      const details=document.createElement('details');details.className='proof-passage';
      const summaryRow=document.createElement('summary');
      const title=document.createElement('span');title.className='proof-title';title.textContent=passage.restoredTitle||passage.sourceTitle||'Untitled';
      summaryRow.append(title,proofBadge(passage.status));
      if(passage.roundTripStatus==='changed')summaryRow.append(proofBadge('changed'));
      details.append(summaryRow);
      const content=document.createElement('div');content.className='proof-body';
      const grid=document.createElement('div');grid.className='proof-grid';
      const column=(heading,text,note)=>{
        const section=document.createElement('section');
        const h=document.createElement('h4');h.textContent=heading;
        const pre=document.createElement('pre');pre.textContent=text??'Not available.';
        section.append(h,pre);
        if(note){const small=document.createElement('small');small.textContent=note;section.append(small);}
        return section;
      };
      grid.append(column('Source',passage.sourceText,passage.sourceTextTruncated?'Stored source text is capped at 4,000 characters; the original file remains authoritative.':null));
      grid.append(column('Restored',passage.restoredText));
      grid.append(column('Re-imported',passage.reimportedText,passage.roundTripStatus==='unavailable'?'Re-import unavailable.':null));
      content.append(grid);
      const edges=document.createElement('ul');edges.className='proof-edges';
      if(!passage.edges.length){const li=document.createElement('li');li.textContent='No literal links.';edges.append(li);}
      for(const edge of passage.edges){
        const li=document.createElement('li');
        const status=document.createElement('span');status.className='edge-status';status.textContent=edge.status;
        const text=document.createElement('span');
        let line=edge.label+' → '+(edge.missing?'missing: ':'')+edge.target;
        if(edge.restored)line+=' · restored: '+edge.restored.label+' → '+(edge.restored.missing?'missing: ':'')+edge.restored.target;
        const repairedFrom=edge.repairedFrom||edge.restored?.repairedFrom;
        if(repairedFrom)line+=' · repaired from missing "'+repairedFrom+'"';
        text.textContent=line;
        li.append(status,text);edges.append(li);
      }
      content.append(edges);details.append(content);list.append(details);
    }
  };
  select.addEventListener('change',renderList);
  renderList();
}
function rehearsalSide(title,data){
  const section=document.createElement('section');
  const heading=document.createElement('h5');heading.textContent=title;section.append(heading);
  const text=document.createElement('p');
  if(!data.present){text.textContent=data.removed?'Choice removed at this index.':'Passage missing at this index.';}
  else{text.textContent=data.label+' → '+(data.missing?'missing: ':'')+data.target;}
  section.append(text);
  if(data.passage){const small=document.createElement('small');small.textContent='Passage: '+data.passage;section.append(small);}
  if(data.repairedFrom){const small=document.createElement('small');small.textContent='Repaired from missing "'+data.repairedFrom+'"';section.append(small);}
  return section;
}
function rehearsalHopCard(hop){
  const card=document.createElement('section');card.className='rehearsal-hop';
  const heading=document.createElement('h4');heading.textContent='Hop '+(hop.index+1)+' · '+hop.choiceLabel;card.append(heading);
  const badge=document.createElement('span');badge.className='proof-status '+hop.status;badge.textContent=hop.status;card.append(badge);
  const grid=document.createElement('div');grid.className='rehearsal-grid';
  grid.append(rehearsalSide('Source',hop.source),rehearsalSide('Edited',hop.edited),rehearsalSide('Twee round-trip',hop.roundTrip));
  card.append(grid);
  return card;
}
function rehearsalDivergenceCard(divergence){
  const card=document.createElement('section');card.className='rehearsal-divergence';card.setAttribute('role','status');
  const heading=document.createElement('h4');heading.textContent='First divergence · hop '+(divergence.hop+1)+', choice '+(divergence.choiceIndex+1);card.append(heading);
  const format=side=>side.present?side.label+' → '+(side.missing?'missing: ':'')+side.target:'no recorded choice';
  const text=document.createElement('p');
  text.textContent='“'+divergence.choiceLabel+'”: source '+format(divergence.source)+'; edited '+format(divergence.edited)+'; Twee round-trip '+format(divergence.roundTrip)+'.';
  card.append(text);
  return card;
}
function renderRouteRehearsal(host,project,reimported){
  const api={start(){return false;}};
  host.replaceChildren();
  const section=document.createElement('section');
  section.className='rehearsal';
  section.setAttribute('aria-label','Route rehearsal');
  const heading=document.createElement('h3');heading.textContent='Route rehearsal';section.append(heading);
  const context=document.createElement('p');context.className='rehearsal-context';
  context.textContent='Late shift at the lighthouse: follow the recorded beam. If the route goes dark, the repair log keeps the keeper’s name.';
  section.append(context);
  const body=document.createElement('div');section.append(body);host.append(section);
  const passages=project.compatibility?.sourceGraph?.passages;
  if(!Array.isArray(passages)||!passages.length){
    const empty=document.createElement('p');empty.className='proof-empty';
    empty.textContent='No source graph is stored for this project. Import a Twine/Twee source or reopen a portable archive to rehearse recorded routes.';
    body.append(empty);return api;
  }
  let state=null;
  const render=()=>{
    body.replaceChildren();
    const controls=document.createElement('div');controls.className='rehearsal-controls';
    if(!state){
      const label=document.createElement('label');label.textContent='Start passage ';
      const select=document.createElement('select');select.id='rehearsalStart';
      for(const passage of passages){
        const option=document.createElement('option');option.value=passage.title;option.textContent=passage.title;if(passage.title==='Start')option.selected=true;select.append(option);
      }
      label.append(select);
      const start=document.createElement('button');start.type='button';start.className='btn secondary';start.id='rehearsalStartBtn';start.textContent='Start rehearsal';
      start.addEventListener('click',()=>{try{state=createRouteRehearsal(project,reimported,{startTitle:select.value});render();}catch(error){toast(error.message);}});
      controls.append(label,start);body.append(controls);
      const hint=document.createElement('p');hint.className='muted';hint.style.fontSize='12px';
      hint.textContent='Choose a source passage, then follow its recorded static choices. No macro, script or HTML is executed.';
      body.append(hint);return;
    }
    const status=document.createElement('p');status.className='rehearsal-status';status.setAttribute('aria-live','polite');
    status.textContent='Hop '+state.hops.length+' of '+state.maxHops+' · '+state.status;controls.append(status);
    const back=document.createElement('button');back.type='button';back.className='btn ghost';back.textContent='Step back';back.disabled=!state.hops.length;
    back.addEventListener('click',()=>{state=stepBackRouteRehearsal(state);render();});
    const reset=document.createElement('button');reset.type='button';reset.className='btn ghost';reset.textContent='Reset';
    reset.addEventListener('click',()=>{state=resetRouteRehearsal(project,reimported,state);render();});
    const save=document.createElement('button');save.type='button';save.className='btn ghost';save.textContent='Download rehearsal';save.disabled=!state.hops.length;
    save.addEventListener('click',()=>{download('panelmancer-route-rehearsal.json',rehearsalReport(state));toast('Route rehearsal downloaded.');});
    controls.append(back,reset,save);body.append(controls);
    if(state.firstDivergence)body.append(rehearsalDivergenceCard(state.firstDivergence));
    if(state.status==='active'){
      const choices=rehearsalChoices(project,reimported,state);
      const choiceBox=document.createElement('div');choiceBox.className='rehearsal-choices';
      for(const choice of choices){
        const button=document.createElement('button');button.type='button';button.className='btn secondary';
        const duplicate=choice.duplicateTotal>1?' · choice '+(choice.duplicateIndex+1)+'/'+choice.duplicateTotal:'';
        button.textContent=choice.label+' → '+(choice.missing?'missing: ':'')+choice.target+duplicate;
        button.addEventListener('click',()=>{try{state=stepRouteRehearsal(project,reimported,state,choice.index);render();}catch(error){toast(error.message);}});
        choiceBox.append(button);
      }
      body.append(choiceBox);
    }else{
      const message=document.createElement('p');message.className='rehearsal-message';
      message.textContent=state.status==='complete'?'The recorded route ends here.':state.status==='broken'?'The route goes dark: no recorded source passage continues from this choice. Repair it in the editor, then rehearse again.':state.status==='limit'?'Rehearsal limit reached ('+state.maxHops+' hops). Reset or step back.':'Rehearsal is not active.';
      body.append(message);
    }
    const hops=document.createElement('div');hops.className='rehearsal-hops';
    for(const hop of state.hops)hops.append(rehearsalHopCard(hop));
    body.append(hops);
  };
  render();
  api.start=title=>{
    try{state=createRouteRehearsal(project,reimported,{startTitle:title});render();}
    catch(error){toast(error.message);return false;}
    section.scrollIntoView({block:'start',behavior:reducedMotion()?'auto':'smooth'});
    (body.querySelector('.rehearsal-choices button')||body.querySelector('.rehearsal-status'))?.focus?.();
    return true;
  };
  return api;
}
const AUDIT_LABELS={'source-gap':'Source gap',broken:'Broken',repaired:'Repaired',retargeted:'Retargeted',removed:'Removed',added:'Added','newly-reachable':'Newly reachable','macro-not-executed':'Macro not executed','unknown-dynamic':'Unknown dynamic',preserved:'Preserved'};
function renderReleaseAudit(host,project,reimported,rehearsal){
  host.replaceChildren();
  const section=document.createElement('section');section.className='release-audit';section.setAttribute('aria-labelledby','releaseAuditHeading');
  const heading=document.createElement('h3');heading.id='releaseAuditHeading';heading.textContent='Release audit';section.append(heading);
  host.append(section);
  let audit;
  try{audit=buildReleaseAudit(project,reimported);}
  catch(error){const p=document.createElement('p');p.className='warning';p.textContent='Release audit unavailable: '+error.message;section.append(p);return;}
  if(!audit.hasSource){const p=document.createElement('p');p.className='proof-empty';p.textContent='No verified import is stored, so there is nothing to audit. Import a Twine or Twee source first.';section.append(p);return;}
  const intro=document.createElement('p');intro.className='muted';
  intro.textContent='Every verified source link, compared with your edits and a fresh Twee round-trip. Literal links are verified static evidence; macro and dynamic passages are listed as unverified scope.';
  section.append(intro);
  const counts=document.createElement('p');counts.className='release-audit-counts';counts.id='releaseAuditCounts';
  const order=['preserved','repaired','retargeted','added','removed','source-gap','broken','newly-reachable','macro-not-executed','unknown-dynamic'];
  counts.textContent=order.filter(key=>audit.counts[key]).map(key=>AUDIT_LABELS[key]+': '+audit.counts[key]).join(' · ')+' · Round-trip changes: '+audit.counts.roundTripChanged+(audit.roundTripAvailable?'':' (round-trip unavailable)');
  section.append(counts);
  const list=document.createElement('ul');list.className='release-audit-list';list.id='releaseAuditList';
  const flagged=flaggedRows(audit);
  if(!flagged.length){const li=document.createElement('li');li.textContent='All verified links are preserved and the round-trip matches.';list.append(li);}
  for(const row of flagged){
    const li=document.createElement('li');li.dataset.status=row.status;
    const badge=document.createElement('span');badge.className='proof-status '+row.status;badge.textContent=AUDIT_LABELS[row.status]||row.status;
    const text=document.createElement('span');
    let line=row.passage;
    if(row.kind==='choice')line+=' · “'+row.choice+'”'+(row.occurrence>1?' #'+row.occurrence:'')+': '+(row.sourceTarget||'(new)')+' → '+(row.currentTarget||'(removed)');
    if(row.repairedFrom)line+=' · repaired from missing “'+row.repairedFrom+'”';
    if(row.reachability==='newly-reachable'&&row.kind==='choice')line+=' · opens a newly reachable passage';
    if(row.roundTrip==='changed')line+=' · round-trip: '+(row.roundTripTarget||'(none)');
    if(row.note)line+=' · '+row.note;
    text.textContent=' '+line+' ';
    li.append(badge,text);
    const panel=row.panelId?project.panels.find(item=>item.id===row.panelId):null;
    if(panel){
      const open=document.createElement('button');open.type='button';open.className='btn ghost';open.textContent='Open passage';
      open.setAttribute('aria-label','Open passage '+panel.title);
      open.addEventListener('click',()=>{$('#proofDialog').close();selected=panel.id;mode='edit';placing=false;render();$('#panelTitle')?.focus();});
      li.append(open);
    }
    const sourcePassages=project.compatibility.sourceGraph.passages;
    if(sourcePassages.some(passage=>passage.title===row.passage)&&rehearsal){
      const rehearse=document.createElement('button');rehearse.type='button';rehearse.className='btn ghost';rehearse.textContent='Rehearse';
      rehearse.setAttribute('aria-label','Rehearse from '+row.passage);
      rehearse.addEventListener('click',()=>rehearsal.start(row.passage));
      li.append(rehearse);
    }
    list.append(li);
  }
  section.append(list);
  const save=document.createElement('button');save.type='button';save.className='btn secondary';save.id='releaseAuditDownload';save.textContent='Download release audit (CSV)';
  save.addEventListener('click',()=>downloadReleaseAudit(audit));
  section.append(save);
}
function showRestorationProof(){
  const dialog=$('#proofDialog'),body=$('#proofBody');
  if(!dialog||!body)return;
  body.innerHTML='<p class="muted">Building source, restored and re-imported proof…</p>';
  if(!dialog.open)dialog.showModal();
  $('#proofCloseBtn')?.focus();
  setTimeout(()=>{
    let proof,error=null,reimported=null;
    try{reimported=reimportProject(project);proof=buildRestorationProof(project,reimported);}
    catch(err){error=err.message;proof=buildRestorationProof(project,null);}
    renderProof(body,proof,error);
    const rehearsalHost=document.createElement('div');
    body.prepend(rehearsalHost);
    const rehearsal=renderRouteRehearsal(rehearsalHost,project,reimported);
    const auditHost=document.createElement('div');
    rehearsalHost.after(auditHost);
    renderReleaseAudit(auditHost,project,reimported,rehearsal);
  },0);
}
$('#proofBtn').addEventListener('click',showRestorationProof);
// First-run choices start the existing sample workflows. Each existing
// handler keeps its own consent prompt and recovery-slot replacement.
$('#firstRunRestore')?.addEventListener('click',()=>$('#twineHistorical')?.click());
$('#firstRunAriadne')?.addEventListener('click',()=>$('#twineAriadne')?.click());
function openRouteIssues(){
  mapOpen=true;renderStoryMap();
  const first=$('#storyMapIssues button');
  (first||$('#storyMap')).scrollIntoView({block:'center',behavior:reducedMotion()?'auto':'smooth'});
  first?.focus({preventScroll:true});
}
$('#proofCloseBtn').addEventListener('click',()=>$('#proofDialog').close());
$('#proofDialog').addEventListener('click',event=>{if(event.target===$('#proofDialog'))$('#proofDialog').close();});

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
  const proofBtn = dialog.querySelector('#restorationProofBtn');
  if (proofBtn) {
    const hasSource = Array.isArray(project.compatibility?.sourceGraph?.passages) && project.compatibility.sourceGraph.passages.length > 0;
    proofBtn.hidden = !hasSource;
    proofBtn.onclick = () => { dialog.close(); showRestorationProof(); };
  }
  const routeBtn = dialog.querySelector('#restorationRouteBtn');
  if (routeBtn) {
    routeBtn.hidden = report.broken.length === 0;
    routeBtn.onclick = () => { dialog.close(); openRouteIssues(); };
  }

  // Set modal accessible name before showing
  const accessibleLabel = report.broken.length === 0
    ? `Story restored successfully: ${preservation.restoredPassages} of ${preservation.sourcePassages} passages, ${preservation.preservedLinks} of ${preservation.sourceStaticLinks} supported links`
    : `Story restored with ${report.broken.length} broken link${report.broken.length === 1 ? '' : 's'} needing repair`;
  dialog.setAttribute('aria-label', accessibleLabel);

  // Show dialog, then focus the next real step: the missing route when one
  // exists, otherwise the restoration proof.
  dialog.showModal();
  const next = [routeBtn, proofBtn, reviewBtn].find(button => button && !button.hidden);
  next?.focus();
}
async function useTwine(html, sourceInfo = null, sample = null) {
  const compatibility = inspectTwine1(html);
  if (compatibility.status === 'review-required' && !window.confirm('This will be a static adaptation, not a faithful runtime restoration.\n\n' + compatibility.issues.join('\n\n') + '\n\nContinue with a static copy? Cancel keeps your current project unchanged.')) return;
  const next = importTwine1(html);
  if (sample?.note) next.sourceNotes += '\n\n' + sample.note;
  if (sample?.provenance) next.provenance = sample.provenance;
  if (next.compatibility && globalThis.crypto?.subtle) { try { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(html)); next.compatibility.sourceSha256 = [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join(''); } catch {} }
  const reason = sample ? 'credited sample restore' : 'Twine 1 import';
  if (replaceProject(next, { reason, label: 'Twine story imported', sourceInfo, success: '' })) showRestorationSummary();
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
// Original Ariadne sample: an opt-in restoration with one intentional gap.
const ARIADNE_NOTE = 'Provenance: Ariadne’s Missing Thread is an original 2026 Panelmancer sample, not a historical work. Plot inspired by the ancient account of Ariadne and the Labyrinth (Plutarch, Theseus 19; no translation copied). Cast: Ariadne as a night-shift archivist; the Minotaur as a customer at Lost & Found, Floor ∞. The thread is a literal link. The "Follow the loose thread" choice intentionally points to the absent passage "Margin". Repair it to "Index" to reach the second ending. Illustrations are existing Panelmancer assets only.';
document.getElementById('twineAriadne').addEventListener('click', async () => {
  if (!window.confirm('Replace the current project with Ariadne’s Missing Thread?\n\nYour current draft will be saved to the recovery slot. You can recover it afterward.')) return;
  try {
    const response = await fetch('assets/twine1-ariadne-thread.html');
    if (!response.ok) throw new Error('Could not load the Ariadne sample.');
    const sourceText = await response.text();
    await useTwine(sourceText, {name:'twine1-ariadne-thread.html', mime:'text/html', content:sourceText}, {note:ARIADNE_NOTE, provenance:'Twine 1 HTML · original Ariadne sample'});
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
  replaceProject(next,{reason:label,label,sourceInfo,success});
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

