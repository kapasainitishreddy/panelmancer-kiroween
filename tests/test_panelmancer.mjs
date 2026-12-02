import test from 'node:test';import assert from 'node:assert/strict';import {parseLegacyScript} from '../panelmancer/model.js';
test('imports and links story cards',()=>{const p=parseLegacyScript(':: FIRST\nOpen the gate. [[SECOND]]\n:: SECOND\nThe guardian stands.');assert.equal(p.panels.length,2);assert.equal(p.panels[0].hotspot.target,'legacy-2');});

import {fromPassages,preservationDiff} from '../panelmancer/model.js';
test('preservation diff proves exact static passage/link retention and names unsupported constructs',()=>{
 const source=[{title:'Start',text:'Open [[Door->Hall]].\n<<if $key>>Conditional route.<<endif>>'},{title:'Hall',text:'[[Leave->End]]'},{title:'End',text:'The end.'}];
 const restored=fromPassages(source,'A small story');
 const report=preservationDiff(source,restored);
 assert.equal(report.exactStaticGraph,true);
 assert.equal(report.preservedLinks,2);
 assert.deepEqual(report.omittedPassages,[]);
 assert.deepEqual(report.macroPassagesNotExecuted,['Start']);
 assert.equal(report.unresolvedSourceLinks.length,0);
});
test('preservation diff makes omissions, broken links and extra links visible',()=>{
 const source=[{title:'Start',text:'[[Next]] [[Missing]]'},{title:'Next',text:'Continue.'},{title:'Tail',text:'Unreachable.'}];
 const restored=fromPassages(source.slice(0,2),'Partial');
 const report=preservationDiff(source,restored);
 assert.deepEqual(report.omittedPassages,['Tail']);
 assert.equal(report.unresolvedSourceLinks.length,1);
 assert.equal(report.exactStaticGraph,false);
});

import {readFileSync} from 'node:fs';
import {importTwee3,importTwine2HTML} from '../panelmancer/legacy.js';
import {validateProject} from '../panelmancer/model.js';
const twee3=readFileSync(new URL('../panelmancer/assets/twee3-demo.twee',import.meta.url),'utf8');
const twine2=readFileSync(new URL('../panelmancer/assets/twine2-demo.html',import.meta.url),'utf8');
test('Twee 3 import uses the MIT Extwee parser and retains passage tags, metadata and provenance',()=>{
 const project=importTwee3(twee3),start=project.panels.find(p=>p.title==='Start');
 assert.equal(project.title,'The Vanishing Archive');
 assert.ok(start.tags.includes('intro'));
 assert.equal(start.metadata.position,'100,100');
 assert.equal(project.compatibility.format,'Twee 3');
 assert.equal(project.compatibility.schema,'story-preservation-review-v1');
 assert.equal(project.compatibility.status,'review-required');
 assert.ok(project.compatibility.scriptPassages>0);
 assert.ok(project.compatibility.stylePassages>0);
 assert.ok(project.compatibility.dynamicPassages>0);
 assert.ok(project.compatibility.privatePassages>0);
 assert.ok(project.compatibility.systemPassages>0);
 assert.ok(project.compatibility.mediaPassages>0);
 assert.equal(project.panels.some(p=>['HiddenState','EmbeddedArtwork','PassageHeader'].includes(p.title)),false);
 const excluded=project.compatibility.excludedPassageMetadata;
 assert.equal(excluded.find(p=>p.title==='HiddenState').reason,'private');
 assert.equal(excluded.find(p=>p.title==='EmbeddedArtwork').reason,'media');
 assert.equal(excluded.find(p=>p.title==='PassageHeader').reason,'system');
 assert.equal(project.compatibility.preservation.exactStaticGraph,true);
 const restored=validateProject(JSON.parse(JSON.stringify(project)));
 assert.deepEqual(restored.panels.find(p=>p.title==='Start').tags,['start','intro']);
 assert.equal(restored.compatibility.format,'Twee 3');
 assert.equal(restored.compatibility.excludedPassageMetadata.find(p=>p.title==='HiddenState').reason,'private');
});
test('Twine 2 HTML import preserves a static branch graph and flags unexecuted macros',()=>{
 const project=importTwine2HTML(twine2);
 assert.equal(project.title,'The Clockwork Archive');
 assert.equal(project.compatibility.format,'Twine 2 HTML');
 assert.ok(project.panels.some(p=>p.title==='Start'&&p.tags.includes('intro')));
 assert.match(project.panels.find(p=>p.title==='Start').text,/clock & bell/);
 assert.match(project.panels.find(p=>p.title==='Start').text,/Café/);
 assert.ok(project.compatibility.dynamicPassages>0);
 assert.ok(project.compatibility.markupPassages>0);
 assert.ok(project.compatibility.mediaPassages>0);
 assert.match(project.panels.find(p=>p.title==='Key').text,/\(if: \$keyFound\)/);
 assert.match(project.panels.find(p=>p.title==='Key').text,/\(else:\)/);
 assert.doesNotMatch(project.panels.find(p=>p.title==='Key').text,/<strong>|<img/);
 assert.equal(project.compatibility.preservation.preservedLinks,1);
 assert.equal(project.compatibility.status,'review-required');
});
test('Twee 3 import accepts a UTF-8 BOM before the first passage header',()=>{
 const project=importTwee3('\uFEFF'+twee3);
 assert.equal(project.title,'The Vanishing Archive');
});
test('Extwee format imports fail closed for malformed files and size limits',()=>{
 assert.throws(()=>importTwee3('not a Twee file'),/No Twee 3 passage header|Malformed passage header|at least 1 story passage/i);
 assert.throws(()=>importTwee3('x'.repeat(2_000_001)),/under 2 MB/);
 assert.throws(()=>importTwine2HTML('<html><body>not Twine</body></html>'),/Not Twine 2 HTML/);
});

import {createBagIt,verifyBagIt,verifyBagItArchive} from '../panelmancer/bagit.js';
test('Panelmancer BagIt 1.0 export verifies payload and tag manifests',async()=>{
 const bag=await createBagIt({baggingDate:'2026-11-21',identifier:'panelmancer-test',payload:[{path:'data/story.json',content:'{"title":"Archive"}'},{path:'data/source.twee',content:':: Start\nHello.'}]});
 const report=await verifyBagIt(bag.files);
 assert.equal(report.valid,true,report.errors.join('; '));
 assert.equal(report.payloadFiles,2);
 assert.ok(bag.archive.length>1024);
 assert.equal((await verifyBagItArchive(bag.archive)).valid,true);
 assert.match(bag.bagInfo,/Payload-Oxum: \d+\.2/);
});
test('Panelmancer BagIt verification detects payload tampering and unsafe paths',async()=>{
 const bag=await createBagIt({baggingDate:'2026-11-21',payload:[{path:'data/story.txt',content:'original'}]});
 const changed=bag.files.map(file=>({path:file.path,bytes:file.bytes.slice()}));
 changed.find(file=>file.path==='data/story.txt').bytes[0]^=1;
 const report=await verifyBagIt(changed);
 assert.equal(report.valid,false);
 assert.ok(report.errors.some(error=>error.includes('hash mismatch')));
 const archive=bag.archive.slice(),needle=new TextEncoder().encode('original');let offset=-1;
 for(let i=0;i<=archive.length-needle.length;i++){if(needle.every((byte,j)=>archive[i+j]===byte)){offset=i;break;}}
 assert.ok(offset>=0,'payload bytes should exist in the USTAR archive');archive[offset]^=1;
 assert.equal((await verifyBagItArchive(archive)).valid,false,'archive-level verification detects payload tampering');
 await assert.rejects(createBagIt({payload:[{path:'data/../escape.txt',content:'x'}]}),/safe, relative/);
});

test('vendored Extwee registers its parser on globalThis when loaded as an ES module',()=>{
 assert.equal(typeof globalThis.Extwee?.parseTwee,'function');
 assert.equal(typeof globalThis.Extwee?.parseTwine2HTML,'function');
 assert.equal(globalThis.Extwee.version,'2.4.3');
});

test('Twine 2 SugarCube macro tokens survive inert parsing without placeholder leakage',()=>{
 const sugarcube=twine2
  .replace('format="Harlowe" format-version="3.3.9"','format="SugarCube" format-version="2.37.3"')
  .replace('The clock &amp; bell has stopped.','The clock &amp; bell has stopped. <<if $keyFound>>Take the key.<<else>>Leave it.<<endif>>');
 const project=importTwine2HTML(sugarcube);
 const text=project.panels.find(p=>p.title==='Start').text;
 assert.match(text,/<<if \$keyFound>>/);
 assert.match(text,/<<else>>/);
 assert.match(text,/<<endif>>/);
 assert.doesNotMatch(text,/PANELMANCER_MACRO_/);
});
