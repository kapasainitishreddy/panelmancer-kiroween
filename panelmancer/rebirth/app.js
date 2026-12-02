import {undoable,busy,transition} from '../../shared/product-ui/interactions.js';
import {createProject,validateProject,updatePanel,approvePanel,removePanel,audit,sourcePages,referenceDistance} from './model.js';
import {SAMPLES,loadSample} from './samples.js';
import {esc,panelMarkup,exportReader} from './presentation.js';
import {spanContext,lexicalAlignment,alignmentSummary,evidenceAppendix} from './ground.js';
import {extractPdf} from './pdf.js';
import {extractEpub} from './epub.js';
import {applyArtPack} from './pack.js';
import {isReplacement,staleFields} from './provenance.js';
import {createBook,validateBook,setChapterProject,setActive,updateAll,bookStatus,exportChapter,exportBook,BOOK_SCHEMA} from './book.js';
import {deriveDraft, groupByScene, analyzeWith, ANALYZERS} from './derive.js';
import {storyboardBrief} from './brief.js';
import {ocrImages,isImageFile} from './ocr/ocr.js';
import {PACK_MARKER,stripBundledImages,mergePackImages} from './persist.js';
const $ = id => document.getElementById(id);
const KEY = 'panelmancer.rebirth.v1';
const BOOK_KEY = 'panelmancer.rebirth.book.v1';
const PACK_KEY = 'panelmancer.rebirth.packArt.v1';
const ANALYSIS_ENDPOINT_KEY = 'panelmancer.rebirth.analysisEndpoint';
// Bundled pack artwork stays byte-identical in the served pack files. Autosave
// strips images that exactly match the bundled pack (localStorage quotas are far
// below the approved ~12.5 MB art set) and rehydrates them from the pack on load;
// user-supplied images always stay inline. Review flags and edits are never in the
// stripped fields.
let bundledArt = null;
let book = null;
let project, selected = null, stagedImage = '', pages = null, epubImages = [], sourceNote = '', dirty = false, draftAnalysis = null;
function notify(message, success = false) {
  $('notice').textContent = message; $('notice').hidden = false;
  $('notice').classList.toggle('success', success);
}
function slimProject() {
  return stripBundledImages(project, bundledArt);
}
async function rehydratePackImages(proj) {
  const sample = SAMPLES.frankensteinIllustrated;
  const manifestUrl = sample.pack.manifest;
  const packDir = manifestUrl.slice(0, manifestUrl.lastIndexOf('/') + 1);
  const manifest = await (await fetch(manifestUrl)).json();
  const fileByBlock = new Map((manifest.panels || []).map(e => [e.blockId, e.file]));
  bundledArt = {};
  const imagesByBlockId = {};
  await Promise.all(proj.panels.map(async p => {
    const file = fileByBlock.get(p.evidence.blockId);
    if (!file || p.image) return;
    try {
      const res = await fetch(packDir + file);
      if (!res.ok) return;
      const blob = await res.blob();
      imagesByBlockId[p.evidence.blockId] = await new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = bad; r.readAsDataURL(blob); });
    } catch { /* reported as missing below */ }
  }));
  bundledArt = imagesByBlockId;
  const failed = proj.panels.filter(p => !p.image && fileByBlock.has(p.evidence.blockId) && !imagesByBlockId[p.evidence.blockId]).map(p => p.evidence.blockId);
  if (failed.length) throw new Error('missing pack artwork ' + failed.join(', '));
  return mergePackImages(proj, imagesByBlockId).project;
}
function store() {
  try {
    if (book) { book = setChapterProject(book, book.active, project); localStorage.setItem(BOOK_KEY, JSON.stringify(book)); localStorage.removeItem(KEY); localStorage.removeItem(PACK_KEY); }
    else {
      const slim = slimProject();
      if (slim) { localStorage.setItem(KEY, JSON.stringify(slim)); localStorage.setItem(PACK_KEY, PACK_MARKER); }
      else { localStorage.setItem(KEY,JSON.stringify(project)); localStorage.removeItem(PACK_KEY); }
      localStorage.removeItem(BOOK_KEY);
    } $('storageState').textContent = 'Saved only in this browser. Export a project backup before clearing site data.'; }
  catch { $('storageState').textContent = 'Browser storage unavailable or full. Save a project backup now to keep your changes.'; }
}
function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content],{type}));
  const link = document.createElement('a');link.href=url;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function fillSource() {
  $('mode').value=project.mode;$('sourceTitle').value=project.source.title;$('author').value=project.source.author;
  $('sourceUrl').value=project.source.url;$('rights').value=project.rights;
  $('sourceText').value=project.source.blocks.map(b=>b.text).join('\n\n');
  // Existing page provenance is retained until the source text is edited.
  pages=sourcePages(project);
  sourceNote=project.source.note;
}
function renderPanels() {
  const useGroups = draftAnalysis && $('groupScenes') && $('groupScenes').checked;
  if (!useGroups) { $('panels').innerHTML=project.panels.map((p,i)=>panelMarkup(project,p,i)).join(''); return; }
  const groups = groupByScene(project, draftAnalysis);
  const indexOf = new Map(project.panels.map((p,i)=>[p.id,i]));
  let html = '';
  for (const g of groups) {
    html += `<h3 class="scene-heading">${esc(g.scene.title)} <small>draft grouping</small></h3>`;
    for (const entry of g.panels) html += panelMarkup(project, project.panels[indexOf.get(entry.id)], indexOf.get(entry.id));
  }
  $('panels').innerHTML = html;
  for (const g of groups) for (const entry of g.panels) {
    if (!entry.cast.length) continue;
    const article = $('panels').querySelector(`article[data-panel="${entry.id}"]`);
    const copy = article && article.querySelector('.panel-copy');
    if (copy) { const chip = document.createElement('p'); chip.className = 'cast-chips'; chip.textContent = 'Draft cast (unconfirmed): ' + entry.cast.join(', '); copy.append(chip); }
  }
}
function render() {
  const report=audit(project);
  renderChapters();
  if($('bookTitle'))$('bookTitle').textContent=project.source.title.split('·')[0].trim();
  $('workspaceTitle').textContent=project.source.title;$('comicTitle').textContent=project.source.title;
  $('comicByline').textContent=project.source.author || 'Source author not specified';
  $('sourceNote').textContent=project.source.note;
  $('editionLabel').textContent={novel:'Story resurrection',archive:'Archive resurrection',research:'Knowledge resurrection'}[project.mode];
  $('theme').value=project.theme;$('layout').value=project.layout;
  $('panels').className='spread '+(project.layout==='webtoon'?'webtoon':'');
  renderPanels();
  $('metrics').innerHTML=`<span><strong>${project.panels.length}</strong> panels</span><span><strong>${project.panels.length-report.broken}</strong> matching source links</span><span><strong>${report.reviewed}/${project.panels.length}</strong> reviewed</span>`;
  $('audit').innerHTML=`<p>${report.covered} of ${report.total} source blocks have panels. ${report.omitted} omitted.</p><ul>${report.warnings.map(w=>'<li>'+esc(w)+'</li>').join('')}</ul>`;
  $('sourceBlocks').innerHTML=project.source.blocks.map(b=>`<div class="source-block"><strong>${esc(b.id)}${b.page?' · PDF page '+b.page:''}</strong><p>${esc(b.text)}</p></div>`).join('');
  $('publishGate').textContent=report.blockers.length ? 'Before publishing: '+report.blockers.join(' ') : 'Ready for reader export. Editorial approval is not independent fact-checking. Attribution and caveats will travel with your reader.';
  $('publish').setAttribute('aria-describedby','publishGate');
  store();
}
function remember(label) {
  const at=book?book.active:null, snapshot=structuredClone(project), savedPages=structuredClone(pages), savedNote=sourceNote;
  const fields=Object.fromEntries(['mode','sourceTitle','author','sourceUrl','rights','sourceText'].map(id=>[id,$(id).value]));
  undoable(label,()=>{if((book?book.active:null)!==at){notify('Switch back to the chapter this change was made in to undo it.');return;}project=structuredClone(snapshot);dirty=true;fillSource();for(const [id,value] of Object.entries(fields))$(id).value=value;pages=structuredClone(savedPages);sourceNote=savedNote;render();});
}
let sampleMeta=null;
/** Replacing a loaded sample's text must not carry the sample's title, author or link onto the new work. */
function dropSampleProvenance(force=false){
  if(!sampleMeta)return;
  if(!force&&!isReplacement(sampleMeta.text,$('sourceText').value))return;
  const ids={title:'sourceTitle',author:'author',url:'sourceUrl'};
  const stale=staleFields(sampleMeta,{title:$('sourceTitle').value,author:$('author').value,url:$('sourceUrl').value});
  for(const k of stale)$(ids[k]).value='';
  sampleMeta=null;
  if(stale.length)notify('Cleared the sample\'s '+stale.map(k=>({title:'title',author:'author',url:'source link'})[k]).join(', ')+' because the source text was replaced. Enter this work\'s own title, author and link.');
}
function clearDraftAnalysis() {
  draftAnalysis = null;
  if ($('groupScenes')) $('groupScenes').checked = false;
  if ($('deriveOut')) $('deriveOut').replaceChildren();
}
function replaceProject(next) { remember('Project replaced'); clearDraftAnalysis(); sampleMeta=null; book=null; project=next;dirty=false;fillSource();transition(render); }
try { const savedBook=localStorage.getItem(BOOK_KEY);if(savedBook){book=validateBook(JSON.parse(savedBook));project=book.chapters.find(c=>c.id===book.active).project;}else{const saved=localStorage.getItem(KEY);project=saved?validateProject(JSON.parse(saved)):loadSample('novel');} }
catch { book=null;project=loadSample('novel');notify('An invalid browser checkpoint was discarded. Restore a backup to recover your work.'); }
if (!book && project && localStorage.getItem(PACK_KEY) === PACK_MARKER) {
  rehydratePackImages(project).then(full => { project = full; fillSource(); render(); notify('Bundled illustration pack reloaded from the app files; your edits and review state were kept.'); }).catch(() => notify('Bundled illustrations could not be reloaded from the app files; text and review state are intact, artwork shows after reopening the illustrated sample.'));
}
fillSource();render();
if($('analysisEndpoint')){try{$('analysisEndpoint').value=localStorage.getItem(ANALYSIS_ENDPOINT_KEY)||'';}catch{}}
$('sourceText').addEventListener('input',()=>{clearDraftAnalysis();dropSampleProvenance();pages=null;epubImages=[];sourceNote='User-supplied text. Original page numbers are not inferred.';dirty=true;});
$('sourceForm').addEventListener('submit',event=>{
  event.preventDefault();
  clearDraftAnalysis();
  try {
    if($('splitChapters').checked){
      const nb=createBook({title:$('sourceTitle').value,author:$('author').value,url:$('sourceUrl').value,mode:$('mode').value,rights:$('rights').value,text:$('sourceText').value,pages:pages ?? undefined,limit:Number($('limit').value),note:sourceNote});
      remember('Book built');book=nb;project=nb.chapters[0].project;dirty=true;render();
      notify(`Split into ${nb.chapters.length} chapter${nb.chapters.length===1?'':'s'}. Each has its own storyboard, review gate and reader export. Panels are spread across each chapter; every source paragraph is kept.`+(nb.chapters.length===1?' No chapter headings were found, so the whole text is one chapter.':''),true);
      return;
    }
    book=null;
    let next=createProject({title:$('sourceTitle').value,author:$('author').value,url:$('sourceUrl').value,mode:$('mode').value,rights:$('rights').value,text:$('sourceText').value,pages:pages ?? undefined,limit:Number($('limit').value),note:sourceNote});
    let grounded=0;
    if(epubImages.length){
      // Assign an image only to panels whose own source document references it.
      // Covers and other unreferenced images are never presented as scene art;
      // they stay available for explicit selection in the panel editor.
      // Paragraph position of each block within its own spine document, for
      // position-anchored matching of source-referenced artwork.
      const paraOf=new Map();{const counter=new Map();for(const b of next.source.blocks){const k=b.page??'none';const n=counter.get(k)||0;paraOf.set(b.id,n);counter.set(k,n+1);}}
      const blocksById=new Map(next.source.blocks.map(b=>[b.id,b]));
      // Image-centric assignment: each referenced image goes to the unclaimed
      // panel nearest its reference point, so the first panel never claims art
      // that sits next to a later passage. Each image is used at most once.
      const artFor=new Map();
      for(const img of epubImages.filter(i=>i.referencedBy.length)){
        let best=null,bestScore=Infinity;
        for(const p of next.panels){
          if(artFor.has(p.id))continue;
          const block=blocksById.get(p.evidence.blockId);
          if(!block||!block.page||!img.referencedBy.includes(block.page))continue;
          const score=referenceDistance(img,block.page,paraOf.get(block.id)||0);
          if(score<bestScore){best=p;bestScore=score;}
        }
        if(best){artFor.set(best.id,img);grounded++;}
      }
      next=validateProject({...next,panels:next.panels.map(p=>{
        const img=artFor.get(p.id);
        if(!img)return p;
        return {...p,image:img.dataUri,artCredit:'Embedded in the source EPUB: '+img.name+' (referenced near this passage in its source document)'};
      })});
    }
    remember('Storyboard rebuilt');project=next;dirty=true;render();
    const unassigned=epubImages.filter(img=>!img.referencedBy.length).length;
    notify(`Created ${project.panels.length} extractive panels. Review each one; no content or artwork was generated by an AI.${grounded?' '+grounded+' panel(s) reuse artwork matched by reference position near their own passage; provenance is named on each panel.':''}${unassigned?' '+unassigned+' further embedded image(s) are available in the panel editor for explicit selection.':''}`,true);
  } catch(error){notify(error.message);}
});
for(const button of document.querySelectorAll('[data-sample]'))button.addEventListener('click',async ()=>{
  const sampleId=button.dataset.sample;
  replaceProject(loadSample(sampleId));
  sampleMeta={title:project.source.title,author:project.source.author,url:project.source.url,text:$('sourceText').value};
  const sample=SAMPLES[sampleId];
  if(sample&&sample.pack){
    notify('Loading the authored illustration pack - excerpt set, not the full chapter…');
    try{
      const packed=await applyArtPack(project,sample);
      project=packed.project;dirty=true;
      bundledArt=Object.fromEntries(packed.project.panels.map(p=>[p.evidence.blockId,p.image]));
      render();
      notify('Loaded eight sourced excerpts with AI-generated illustrations. Each panel names its illustration as author-prepared and not yet editor-reviewed; review each panel before publishing. Not the full chapter.',true);
    }catch(error){notify('The illustration pack failed to load ('+error.message+'). The excerpts remain with schematic art.');}
  }else{
    notify('Loaded selected short quotations with explicitly authored demo adaptations. Not a full work.',true);
  }
});
for(const id of ['theme','layout'])$(id).addEventListener('change',()=>{if(book){book=updateAll(setChapterProject(book,book.active,project),{[id]:$(id).value});project=book.chapters.find(c=>c.id===book.active).project;}else project=validateProject({...project,[id]:$(id).value});dirty=true;render();});
$('rights').addEventListener('change',()=>{if(book){book=updateAll(setChapterProject(book,book.active,project),{rights:$('rights').value});project=book.chapters.find(c=>c.id===book.active).project;}else project=validateProject({...project,rights:$('rights').value});dirty=true;render();});
$('evidenceDoc').addEventListener('click',()=>{try{download('panelmancer-evidence-appendix.md',evidenceAppendix(project),'text/markdown');notify('Evidence appendix saved: each panel with its exact source span, quotation or adaptation label, and word-overlap note.');}catch(error){notify('Could not build the appendix: '+error.message);}});
$('backup').addEventListener('click',()=>{download(book?'panelmancer-book.json':'panelmancer-project.json',JSON.stringify(book?setChapterProject(book,book.active,project):project,null,2),'application/json');notify('Project backup exported. It contains all imported source blocks and artwork; share only material you are authorized to disclose.',true);});
$('restore').addEventListener('change',async event=>{
  try {
    const file=event.target.files[0];if(!file)return;if(file.size>24000000)throw new Error('Project backups must be under 24 MB.'); // raised 2026-11-28 (assistant review): the cinematic art pack embeds ~12.5 MB of base64 PNG art in the project JSON
    const parsed=JSON.parse(await busy('restore-project',$('panels'),()=>file.text()));
    if(parsed&&parsed.schema===BOOK_SCHEMA){const restoredBook=validateBook(parsed,{restore:true});replaceProject(restoredBook.chapters.find(c=>c.id===restoredBook.active).project);book=restoredBook;dirty=true;render();notify('Book restored with its chapters. Review flags were reset: imported approval claims are not trusted.',true);return;}
    const candidate=validateProject(parsed,{restore:true});
    replaceProject(candidate);dirty=true;notify('Backup restored. Review flags were reset: imported approval claims are not trusted.',true);
  }catch(error){notify('Restore rejected: '+error.message);}finally{event.target.value='';}
});
$('publish').addEventListener('click',()=>{
  try {const html=book?exportChapter(setChapterProject(book,book.active,project),book.active):exportReader(project);download(book?`panelmancer-${book.active}-reader.html`:'panelmancer-reader.html',html,'text/html');notify('Offline comic reader exported with source references and caveats. Open the file, then use browser Print → Save as PDF for a printable edition.',true);}
  catch(error){notify(error.message);$('publishGate').scrollIntoView({block:'nearest'});}
});
$('groupScenes').addEventListener('change',()=>render());
function renderChapters(){
  const bar=$('chapterBar');bar.hidden=!book;if(!book)return;
  const live=setChapterProject(book,book.active,project),st=bookStatus(live);
  $('chapterSelect').innerHTML=live.chapters.map((c,i)=>{const r=st.rows[i];return `<option value="${esc(c.id)}"${c.id===live.active?' selected':''}>${i+1}. ${esc(c.title)} (${r.reviewed}/${r.panels} reviewed)</option>`;}).join('');
  $('chapterStatus').textContent=`${live.chapters.length} chapters · ${st.reviewed} of ${st.panels} panels reviewed · ${st.ready} chapter${st.ready===1?'':'s'} ready to export`;
}
$('chapterSelect').addEventListener('change',event=>{
  try{clearDraftAnalysis();book=setActive(setChapterProject(book,book.active,project),event.target.value);project=book.chapters.find(c=>c.id===book.active).project;dirty=true;render();window.scrollTo({top:$('workspace').offsetTop,behavior:'auto'});}
  catch(error){notify(error.message);}
});
$('exportChapter').addEventListener('click',()=>$('publish').click());
$('exportBook').addEventListener('click',()=>{try{const html=exportBook(setChapterProject(book,book.active,project));download('panelmancer-book-reader.html',html,'text/html');notify('Whole-book offline reader exported: one file, contents list, every chapter with its own source traces. Excerpts only, up to 24 panels per chapter.',true);}catch(error){notify(error.message);}});
function renderDraft(draft, analyzerLabel) {
  $('deriveOut').innerHTML='<p class="hint">Analyzer: '+esc(analyzerLabel)+'</p>'+draft.warnings.map(w=>`<p class="hint">${esc(w)}</p>`).join('')
    +'<h3>Suggested cast</h3>'+(draft.cast.length?'<ul>'+draft.cast.map(c=>`<li><strong>${esc(c.name)}</strong> · ${c.mentions} mentions · ${c.blockIds.join(', ')}</li>`).join('')+'</ul>':'<p class="hint">No recurring capitalized names found in this source.</p>')
    +'<h3>Suggested scenes</h3><ul>'+draft.scenes.map(sc=>`<li>${esc(sc.title)} · ${sc.blockIds[0]}\u2013${sc.blockIds[sc.blockIds.length-1]}</li>`).join('')+'</ul>';
}
$('deriveBtn').addEventListener('click',async ()=>{
  const id=$('analyzerId')?$('analyzerId').value:'heuristic-mentions';
  const endpoint=($('analysisEndpoint')&&$('analysisEndpoint').value||'').trim();
  if($('analysisEndpoint')){try{endpoint?localStorage.setItem(ANALYSIS_ENDPOINT_KEY,endpoint):localStorage.removeItem(ANALYSIS_ENDPOINT_KEY);}catch{}}
  const analyzer=ANALYZERS.find(a=>a.id===id);
  try {
    $('deriveBtn').disabled=true;
    const draft=await analyzeWith(id,project,{endpoint:endpoint||undefined,token:($('analysisToken')&&$('analysisToken').value)||undefined});
    renderDraft(draft,analyzer?analyzer.label:id);
    draftAnalysis=draft;
    if ($('groupScenes')) $('groupScenes').checked = true;
    render();
    notify(id==='mock-pipeline'?'Mock pipeline run complete: no network call was made; the content is the local heuristic in the service envelope, not AI analysis.':id==='model-backed'?'Model-backed draft returned through your configured proxy. Source text left this device for it. Confirm or discard each suggestion yourself.':'Draft analysis is heuristic: confirm or discard each suggestion yourself.',true);
  } catch(error){notify(error.message);}
  finally{$('deriveBtn').disabled=false;}
});
$('briefBtn').addEventListener('click',()=>{try{download('panelmancer-art-brief.md',storyboardBrief(project,draftAnalysis||undefined),'text/markdown');notify('Art brief saved. It is a hand-off sheet with empty art slots, not finished art.',true);}catch(error){notify('Could not build the brief: '+error.message);}});
$('sourceFile').addEventListener('change',async event=>{
  const files=[...event.target.files],file=files[0];if(!file)return;let ocrMsg='';
  try {
    if(isImageFile(file)) {
      notify('Reading the scan with the on-device OCR engine. The image stays on this device…');
      const result=await busy('ocr-import',$('panels'),async()=>ocrImages(files,{progress:(n,total)=>{if(n)notify(`Recognizing page ${n} of ${total} on this device…`);}}));
      pages=result.pages;epubImages=[];
      sourceNote=`OCR draft from ${result.pages.length}/${result.totalPages} scanned image${result.totalPages>1?'s':''}, recognized on this device as printed English text. Expect misread characters: correct the text below before building. Handwriting is not supported.${result.missing.length?' Images with no recognized text: '+result.missing.join(', ')+'.':''}${result.lowConfidence.length?' Low-confidence pages: '+result.lowConfidence.map(p=>p.page+' ('+p.confidence+'%)').join(', ')+'.':''} Numbers are the order the images were chosen.`;
      $('sourceText').value=pages.map(p=>p.text).join('\n\n');dropSampleProvenance(true);
      ocrMsg='Scan read on this device. It is an uncorrected draft: check the text for misread characters before building.'+(result.missing.length?` No text found in image ${result.missing.join(', ')}.`:'')+(result.lowConfidence.length?` Low confidence on page ${result.lowConfidence.map(p=>p.page+' ('+p.confidence+'%)').join(', ')}.`:'');
    } else if(/\.pdf$/i.test(file.name)) {
      if(file.size>10*1024*1024)throw new Error('Choose a PDF under 10 MB.');
      if(!$('allowPdf').checked)throw new Error('First allow the external PDF.js library above. PDF bytes stay local; only library files are fetched.');
      notify('Reading the PDF text layer locally…');
      const result=await busy('pdf-import',$('panels'),async()=>extractPdf(await file.arrayBuffer(),{progress:(p,total)=>notify(`Reading PDF page ${p} of ${total} locally…`)}));
      if(result.missing.length)throw new Error(`Pages ${result.missing.join(', ')} have no text layer. Use a text-only excerpt or supply a transcription so no pages are silently omitted.`);
      pages=result.pages;epubImages=[];
      sourceNote=`Imported PDF text layer: ${result.pages.length}/${result.totalPages} pages have text. Reading order and formulas require review.${result.missing.length?' Pages without extractable text: '+result.missing.join(', ')+'. No OCR was run.':''}`;
      $('sourceText').value=pages.map(p=>p.text).join('\n\n');dropSampleProvenance(true);
    } else if(/\.epub$/i.test(file.name)) {
      if(file.size>10*1024*1024)throw new Error('Choose an EPUB under 10 MB.');
      notify('Reading the EPUB locally. Nothing is uploaded…');
      const result=await busy('epub-import',$('panels'),async()=>extractEpub(await file.arrayBuffer(),{progress:(p,total)=>notify(`Reading EPUB spine document ${p} of ${total} locally…`)}));
      if(result.missing.length)throw new Error(`Spine documents ${result.missing.join(', ')} have no extractable text. Use a text-only excerpt or supply a transcription so no chapters are silently omitted.`);
      pages=result.pages;
      epubImages=result.images;
      const sceneRefs=result.images.filter(img=>img.referencedBy.length).length, looseRefs=result.images.length-sceneRefs;
      sourceNote=`Imported EPUB text: ${result.pages.length}/${result.totalPages} spine documents have text. Numbers are spine (reading-order) positions, not printed pages.${sceneRefs?` ${sceneRefs} embedded image${sceneRefs>1?'s are':' is'} referenced by the text and will be matched to the nearest panel by reference position, with archive-path provenance.`:''}${looseRefs?` ${looseRefs} embedded image${looseRefs>1?'s are':' is'} not referenced by any spine document and ${looseRefs>1?'are':'is'} offered only for explicit editorial selection, never auto-assigned.`:''}${result.images.length?'':' No usable embedded images were found.'}${result.imagesSkipped?` ${result.imagesSkipped} embedded image${result.imagesSkipped>1?'s were':' was'} skipped (over 1.4 MB, missing, or an unsupported type).`:''} Fixed-layout content and DRM-protected books are not imported.`;
      $('sourceText').value=pages.map(p=>p.text).join('\n\n');dropSampleProvenance(true);
      $('sourceTitle').value=(result.title||file.name.replace(/\.[^.]+$/,'')).slice(0,160);
      $('author').value=(result.author||'').slice(0,140);
    } else {
      if(!/\.(txt|md)$/i.test(file.name)||file.size>1000000)throw new Error('Use TXT/Markdown under 1 MB, a text-based PDF, a reflowable EPUB, or a PNG/JPEG scan of printed English text. DOCX and handwriting are not supported.');
      const text=await busy('text-import',$('panels'),()=>file.text());if(!text.trim())throw new Error('This file contains no readable text.');
      if(text.length>250000)throw new Error('Select a passage under 250,000 characters.');
      $('sourceText').value=text;dropSampleProvenance(true);pages=null;epubImages=[];sourceNote='Imported text. Original page numbers are not available.';
    }
    if(!/\.epub$/i.test(file.name)){$('sourceTitle').value=file.name.replace(/\.[^.]+$/,'').slice(0,160);$('author').value='';}
    $('sourceUrl').value='';$('rights').value='unknown';clearDraftAnalysis();dirty=true;
    notify(ocrMsg?ocrMsg+' Then declare your rights and choose Build storyboard.':'Source loaded into the form. Declare your rights and choose Build storyboard. The previous comic is unchanged until then.',true);
  } catch(error){notify(error.message);}finally{event.target.value='';}
});
$('panels').addEventListener('click',event=>{const button=event.target.closest('[data-edit]');if(button)openEditor(button.dataset.edit);});
function updateWordCheck(){const panel=project.panels.find(p=>p.id===selected);if(!panel)return;const block=project.source.blocks.find(b=>b.id===panel.evidence.blockId);$('wordCheck').textContent=alignmentSummary(lexicalAlignment($('editCaption').value,panel.evidence.quote,block.text),panel.evidence.start+1,panel.evidence.end);}
function openEditor(id) {
  const panel=project.panels.find(p=>p.id===id);if(!panel)return;selected=id;stagedImage=panel.image;
  const block=project.source.blocks.find(b=>b.id===panel.evidence.blockId);
  $('editTitle').value=panel.title;$('editCaption').value=panel.caption;$('editNote').value=panel.note;$('artCredit').value=panel.artCredit;
  $('evidenceLocation').textContent=`${block.id}${block.page?' · PDF page '+block.page:''} · characters ${panel.evidence.start+1}–${panel.evidence.end}`;
  $('evidenceQuote').textContent=panel.evidence.quote;
  {const c=spanContext(block.text,panel.evidence.start,panel.evidence.end),box=$('evidenceContext');box.textContent='';box.append('Where it sits in the source block: ',(c.cutBefore?'… ':'')+c.before);const m=document.createElement('mark');m.textContent=c.span;box.append(m,c.after+(c.cutAfter?' …':''));}
  updateWordCheck();
  $('artStatus').textContent=panel.image?'Custom artwork retained in this project.':'No illustration yet. Add your own image; nothing is generated for you.';
  const picker=$('sourceArt');
  picker.innerHTML='<option value="">Choose a source image…</option>'+epubImages.map((img,i)=>`<option value="${i}">${esc(img.name)}${img.referencedBy.length?' (referenced by spine document '+img.referencedBy.join(', ')+')':' (not referenced by the text)'}</option>`).join('');
  $('sourceArtRow').hidden=!epubImages.length;picker.value='';
  $('moveUp').disabled=project.panels.indexOf(panel)===0;$('moveDown').disabled=project.panels.indexOf(panel)===project.panels.length-1;
  $('removePanel').disabled=project.panels.length<=1;
  $('editor').showModal();
}
function applyEditor(approve) {
  try {
    if(!$('editorForm').reportValidity())return;
    let next=updatePanel(project,selected,{title:$('editTitle').value,caption:$('editCaption').value,note:$('editNote').value,image:stagedImage,artCredit:$('artCredit').value});
    if(approve)next=approvePanel(next,selected);
    remember(approve?'Panel approved':'Panel updated');project=next;dirty=true;$('editor').close();render();notify(approve?'Panel reviewed. Its source reference remains attached.':'Draft saved. Editing resets the review flag.',true);
  } catch(error){notify(error.message);}
}
$('editorForm').addEventListener('submit',event=>{event.preventDefault();applyEditor(false);});
$('approve').addEventListener('click',()=>applyEditor(true));$('closeEditor').addEventListener('click',()=>$('editor').close());
$('restoreQuote').addEventListener('click',()=>{$('editCaption').value=project.panels.find(p=>p.id===selected).evidence.quote;updateWordCheck();});
$('editCaption').addEventListener('input',updateWordCheck);
$('removeArt').addEventListener('click',()=>{stagedImage='';$('artCredit').value='No illustration added';$('artStatus').textContent='The image will be removed when saved.';});
$('removePanel').addEventListener('click',()=>{
  if(project.panels.length<=1)return notify('A storyboard keeps at least one panel. Remove its source paragraphs instead.');
  remember('Panel removed');
  try{project=removePanel(project,selected);}catch(error){return notify(error.message);}
  selected=project.panels[0].id;
  dirty=true;$('editor').close();render();
  notify('Panel removed. Its source paragraph stays in the record and is now counted as uncovered in the review summary.',true);
});
for(const [id,delta] of [['moveUp',-1],['moveDown',1]])$(id).addEventListener('click',()=>{
  const next=structuredClone(project),index=next.panels.findIndex(p=>p.id===selected),to=index+delta;
  if(to<0||to>=next.panels.length)return;
  [next.panels[index],next.panels[to]]=[next.panels[to],next.panels[index]];next.panels.forEach(p=>p.reviewed=false);
  remember('Panel moved');project=validateProject(next);dirty=true;$('editor').close();render();notify('Panel order changed. Review the new sequence before publishing.',true);
});
$('sourceArt').addEventListener('change',event=>{
  const img=epubImages[Number(event.target.value)];if(!img)return;
  stagedImage=img.dataUri;$('artCredit').value='Embedded in the source EPUB: '+img.name;
  $('artStatus').textContent='Source image staged. Save or approve this panel to apply it.';
});
$('panelArt').addEventListener('change',async event=>{
  try {
    const file=event.target.files[0];if(!file)return;
    if(!['image/png','image/jpeg','image/webp','image/avif'].includes(file.type)||file.size>1400000)throw new Error('Use a raster PNG/JPEG/WebP/AVIF under 1.4 MB. SVG uploads are not accepted.');
    const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});
    const image=new Image();image.src=data;await image.decode();stagedImage=data;
    $('artCredit').value='User-supplied illustration: '+file.name;$('artStatus').textContent='Image decoded successfully. Save or approve this panel to apply it.';
  }catch(error){$('artStatus').textContent='Image rejected: '+error.message;}finally{event.target.value='';}
});
$('clearData').addEventListener('click',()=>{
  try{localStorage.removeItem(KEY);localStorage.removeItem(BOOK_KEY);localStorage.removeItem(PACK_KEY);}catch{}
  replaceProject(loadSample('novel'));notify('Your saved source and artwork were removed. Only the public demo now remains in local storage.',true);
});
