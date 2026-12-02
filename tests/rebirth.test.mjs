import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../panelmancer/rebirth/model.js';
const input={title:'Cork notebook',mode:'research',text:'We examined a thin slice of cork under the microscope.\n\nWe observed small compartments; this suggests a porous structure.\n\nThe estimate was 12 units, but the sample was small and the effect may not generalize.',rights:'owned'};
function project(){return m.createProject(input);}
test('extracts intact blocks with no made-up page numbers',()=>{assert.equal(typeof m.createProject,'function');const p=project();assert.equal(p.source.blocks.length,3);assert.equal(p.source.blocks[0].page,null);assert.equal(p.panels.length,3);assert.equal(p.panels[2].caption,p.source.blocks[2].text);});
test('preserves original quotation evidence and rejects altered offsets',()=>{const p=project();assert.equal(m.audit(p).broken,0);p.panels[0].evidence.quote='invented';assert.throws(()=>m.validateProject(p),/evidence|source/i);});
test('research mode retains numerical and uncertain claims',()=>{const p=project();assert.match(p.panels[2].caption,/12 units/);assert.match(p.panels[2].caption,/may not generalize/);assert.ok(m.audit(p).warnings.some(x=>/clinical|scientific|historical|review/i.test(x)));});
test('editing an approved panel invalidates review and labels adaptation',()=>{let p=project();p=m.approvePanel(p,p.panels[0].id);assert.equal(p.panels[0].reviewed,true);const old=structuredClone(p);p=m.updatePanel(p,p.panels[0].id,{caption:'A new interpretation.'});assert.equal(p.panels[0].reviewed,false);assert.equal(p.panels[0].captionKind,'adaptation');assert.deepEqual(old.panels[0].caption,old.source.blocks[0].text);});
test('missing rights and unreviewed panels block reader export but not backups',()=>{const p=m.createProject({...input,rights:'unknown'});assert.ok(m.audit(p).blockers.length>=2);assert.doesNotThrow(()=>m.validateProject(p));});
test('all reviews and declared rights permit export; not scientific certification',()=>{let p=project();for(const panel of p.panels)p=m.approvePanel(p,panel.id);assert.equal(m.audit(p).blockers.length,0);assert.equal(m.audit(p).reviewed,3);});
test('bounded panel selection reports omitted source blocks explicitly',()=>{const p=m.createProject({...input,text:Array.from({length:20},(_,i)=>`Paragraph ${i+1} retains its original wording.`).join('\n\n'),limit:6});assert.equal(p.panels.length,6);assert.equal(p.source.blocks.length,20);assert.equal(m.audit(p).omitted,14);assert.ok(m.audit(p).warnings.some(x=>/14/.test(x)));});
test('invalid mode, oversized source and no readable source fail visibly',()=>{assert.throws(()=>m.createProject({...input,mode:'anything'}));assert.throws(()=>m.createProject({...input,text:''}));assert.throws(()=>m.createProject({...input,text:'a'.repeat(250001)}));});
test('image paths and unsafe source URLs are rejected',()=>{const p=project();assert.throws(()=>m.updatePanel(p,p.panels[0].id,{image:'data:image/svg+xml,<svg onload=alert(1)>'}));assert.throws(()=>m.createProject({...input,url:'javascript:alert(1)'}));});
test('roundtrip validation preserves Unicode and source attribution',()=>{const p=m.createProject({...input,title:'పాత కథ — A paper',text:'పాత కథ. A candle glows.\n\nA second note stays intact.'});assert.deepEqual(m.validateProject(JSON.parse(JSON.stringify(p))),p);});
test('research absent sections are not invented',()=>{const p=m.createProject({...input,text:'A short observation about a specimen.'});assert.ok(!p.panels.some(x=>x.title==='Proven result'));assert.ok(m.audit(p).warnings.some(x=>/not.*full|full.*not|selected/i.test(x)));});
test('PDF pages retain real input page provenance',()=>{const p=m.createProject({...input,pages:[{page:2,text:'The observation comes from PDF page two.'},{page:4,text:'The next passage was on page four.'}],text:undefined});assert.equal(p.source.blocks[0].page,2);assert.equal(p.panels[1].evidence.blockId,'b2');});
test('restoring backup clears untrusted review flags',()=>{const p=project();p.panels.forEach(x=>x.reviewed=true);const restored=m.validateProject(p,{restore:true});assert.ok(restored.panels.every(x=>x.reviewed===false));});
test('changing source reference metadata resets editorial reviews',()=>{let p=project();p=m.approvePanel(p,p.panels[0].id);p=m.setMetadata(p,{title:'A changed edition'});assert.ok(p.panels.every(x=>!x.reviewed));});

const {exportReader,esc} = await import('../panelmancer/rebirth/presentation.js');
const {loadSample,SAMPLES} = await import('../panelmancer/rebirth/samples.js');
test('all three curated modes include exact sources and disclose authored adaptations',()=>{for(const mode of Object.keys(SAMPLES)){const p=loadSample(mode);assert.equal(m.audit(p).broken,0);assert.ok(p.source.url.startsWith('https:'));assert.ok(p.panels.every(x=>x.captionKind==='adaptation'&&!x.reviewed));}});
test('reader blocks unreviewed export and escapes imported HTML',()=>{let p=m.createProject({...input,title:'</title><script>alert(1)</script>',text:'A <script>alert(1)</script> is text, not code.'});assert.throws(()=>exportReader(p),/Review/);for(const panel of p.panels)p=m.approvePanel(p,panel.id);const html=exportReader(p);assert.ok(!html.includes('<script>alert(1)</script>'));assert.ok(html.includes('&lt;script&gt;'));assert.ok(html.includes("default-src 'none'"));});
test('exported reader retains caveats and citations without external assets or scripts',()=>{let p=loadSample('research');for(const panel of p.panels)p=m.approvePanel(p,panel.id);const html=exportReader(p);assert.match(html,/Trace to original/);assert.match(html,/not.*microscope|not.*reproduction/);assert.ok(!/<script\b/i.test(html));assert.ok(!/src="https?:/i.test(html));});
const {extractPdf}=await import('../panelmancer/rebirth/pdf.js');
test('PDF adapter retains page indices and explicitly reports pages without text',async()=>{let destroyed=false;const pdfjs={getDocument:()=>({promise:Promise.resolve({numPages:2,getPage:async p=>({getTextContent:async()=>({items:p===1?[{str:'Actual text',hasEOL:true}]:[]}),cleanup(){}}),destroy:async()=>{destroyed=true;}})})};const result=await extractPdf(new ArrayBuffer(1),{pdfjs});assert.equal(result.pages[0].page,1);assert.deepEqual(result.missing,[2]);assert.ok(destroyed);});
test('PDF adapter rejects scans rather than inventing OCR',async()=>{const pdfjs={getDocument:()=>({promise:Promise.resolve({numPages:1,getPage:async()=>({getTextContent:async()=>({items:[]})}),destroy:async()=>{}})})};await assert.rejects(()=>extractPdf(new ArrayBuffer(1),{pdfjs}),/OCR is not implemented/);});
test('restored long documents regroup paragraphs without inventing extra PDF pages',()=>{assert.equal(typeof m.sourcePages,'function');const p=m.createProject({...input,text:Array.from({length:100},(_,i)=>`Paragraph ${i}`).join('\n\n')});assert.equal(m.sourcePages(p).length,1);const rebuilt=m.createProject({...input,pages:m.sourcePages(p),text:undefined});assert.equal(rebuilt.source.blocks.length,100);});
test('embedded artwork has a total budget so exported backups remain restorable',()=>{let p=m.createProject({...input,text:Array.from({length:6},()=> 'A passage to illustrate.').join('\n\n')});p.panels.forEach(x=>x.image='data:image/png;base64,'+'A'.repeat(2900000));assert.throws(()=>m.validateProject(p),/artwork.*budget|budget.*artwork/i);});


import {readFileSync} from 'node:fs';
test('the real-PDF browser fixture is a two-page text PDF, not a renamed text file',()=>{
 const bytes=readFileSync(new URL('./fixtures/panelmancer-two-page-text.pdf',import.meta.url));
 const source=bytes.toString('latin1');
 assert.ok(source.startsWith('%PDF-1.4'));
 assert.match(source,/\/Count 2/);
 assert.match(source,/Panelmancer PDF fixture page one/);
 assert.match(source,/Panelmancer PDF fixture page two/);
});
test('PDF adapter enforces the 10 MB input ceiling before opening a document',async()=>{
 let calls=0;const pdfjs={getDocument(){calls++;throw new Error('must not be called');}};
 await assert.rejects(()=>extractPdf(new ArrayBuffer(10*1024*1024+1),{pdfjs}),/under 10 MB/);
 assert.equal(calls,0);
});
test('PDF adapter enforces the 60-page ceiling and destroys the loaded document',async()=>{
 let pageCalls=0,destroyed=false;
 const pdfjs={getDocument:()=>({promise:Promise.resolve({numPages:61,getPage:async()=>{pageCalls++;},destroy:async()=>{destroyed=true;}})})};
 await assert.rejects(()=>extractPdf(new ArrayBuffer(1),{pdfjs}),/no more than 60 pages/);
 assert.equal(pageCalls,0);assert.equal(destroyed,true);
});
test('PDF adapter enforces its extracted-text ceiling and destroys the document',async()=>{
 let destroyed=false;
 const pdfjs={getDocument:()=>({promise:Promise.resolve({numPages:1,getPage:async()=>({getTextContent:async()=>({items:[{str:'x'.repeat(250001)}]})}),destroy:async()=>{destroyed=true;}})})};
 await assert.rejects(()=>extractPdf(new ArrayBuffer(1),{pdfjs}),/text exceeds the baseline limit/);
 assert.equal(destroyed,true);
});
test('PDF adapter reports progress and cleans every page after successful extraction',async()=>{
 const progress=[],cleaned=[];let destroyed=false;
 const pdfjs={getDocument:()=>({promise:Promise.resolve({numPages:2,getPage:async number=>({getTextContent:async()=>({items:[{str:'Page '+number+' text',hasEOL:true}]}),cleanup(){cleaned.push(number);}}),destroy:async()=>{destroyed=true;}})})};
 const result=await extractPdf(new ArrayBuffer(1),{pdfjs,progress:(page,total)=>progress.push([page,total])});
 assert.deepEqual(progress,[[1,2],[2,2]]);
 assert.deepEqual(cleaned,[1,2]);assert.equal(destroyed,true);
 assert.deepEqual(result.pages.map(page=>page.page),[1,2]);
});
test('PDF adapter translates password failures and destroys the loading task',async()=>{
 let destroyed=false;const error=new Error('encrypted');error.name='PasswordException';
 const pdfjs={getDocument:()=>({promise:Promise.reject(error),destroy:async()=>{destroyed=true;}})};
 await assert.rejects(()=>extractPdf(new ArrayBuffer(1),{pdfjs}),/Password-protected PDFs are not supported/);
 assert.equal(destroyed,true);
});

test('editorial panel removal discloses the paragraph as uncovered, without touching other panels',()=>{
 let p=project();
 p=m.approvePanel(p,p.panels[1].id);
 const before=m.audit(p), kept=structuredClone(p.panels[0]);
 p=m.removePanel(p,p.panels[2].id);
 assert.equal(p.panels.length,2);
 const after=m.audit(p);
 assert.equal(after.omitted,before.omitted+1,'removed panel paragraph counted as uncovered');
 assert.ok(after.warnings.some(x=>/1 source paragraphs? ha(?:s|ve) no panel/.test(x)),'omission warning updated');
 assert.deepEqual(p.panels[0],kept,'other panels unchanged');
 assert.equal(p.panels[1].reviewed,true,'review state of remaining panels preserved');
 assert.doesNotThrow(()=>m.validateProject(JSON.parse(JSON.stringify(p))),'backup round-trip');
});
test('panel removal guards the last panel and unknown ids',()=>{
 let p=project();
 assert.throws(()=>m.removePanel(p,'nope'),/not found/i);
 p=m.removePanel(p,p.panels[0].id);
 p=m.removePanel(p,p.panels[0].id);
 assert.equal(p.panels.length,1);
 assert.throws(()=>m.removePanel(p,p.panels[0].id),/at least one panel/);
 assert.equal(p.panels.length,1,'failed removal removes nothing');
});
test('a fully reviewed storyboard stays exportable after removing a panel',()=>{
 let p=project();
 p=m.removePanel(p,p.panels[0].id);
 for(const panel of p.panels)p=m.approvePanel(p,panel.id);
 assert.equal(m.audit(p).blockers.length,0);
 const html=exportReader(p);
 assert.equal((html.match(/class="comic-panel"/g)||[]).length,2,'removed panel absent as a panel');
 assert.match(html,/Selected excerpts/);
});
