import './vendor/extwee.core.min.js';
import {fromPassages, auditProject, splitLongPassages, preservationDiff, sourceGraphFromProject} from './model.js';

/** Read historic Twine 1 output as inert text, never as an executable page.
 * https://github.com/iftechfoundation/twine-specs/blob/master/twine-1-htmloutput-doc.md
 * Deliberately rejects obfuscation; macros are preserved as text, not executed.
 */
export function inspectTwine1(html, doc = document) {
  if (typeof html !== 'string' || html.length > 2_000_000) throw new Error('Use a Twine 1 HTML file under 2 MB.');
  const template = doc.createElement('template');
  template.innerHTML = html;
  const store = template.content.querySelector('#storeArea, #store-area');
  if (!store) throw new Error('No historic Twine 1 storeArea found.');
  const records = [...store.children].filter(node => node.hasAttribute('tiddler'));
  const count = predicate => records.filter(predicate).length;
  const macros = count(node => /<<[\s\S]*?>>/.test(node.textContent || ''));
  const scripts = count(node => /(^|\s)script(\s|$)/i.test(node.getAttribute('tags') || '') || node.querySelector('script'));
  const media = count(node => /(^|\s)Twine\.image(\s|$)/i.test(node.getAttribute('tags') || '') || node.querySelector('img,audio,video,iframe,object,embed') || /<(?:img|audio|video|iframe|object|embed)\b/i.test(node.textContent || ''));
  const styled = count(node => /(^|\s)stylesheet(\s|$)/i.test(node.getAttribute('tags') || '') || node.querySelector('style'));
  const dynamic = count(node => /\$[A-Za-z_]|\[\[[^\]]*\]\s*\[/.test(node.textContent || ''));
  const markup = count(node => /<(?:\/?[a-z][a-z0-9:-]*|!doctype)\b[^>]*>/i.test((node.innerHTML || '').replace(/<<[\s\S]*?>>/g, '')));
  const issues = [];
  if (macros) issues.push(`${macros} passage(s) contain macros: conditions, variables and includes are not executed; visible routes may differ from the original.`);
  if (scripts) issues.push(`${scripts} passage(s) contain scripts: executable behavior is not restored.`);
  if (media) issues.push(`${media} passage(s) contain embedded media: source media is not imported; editor artwork is not original story artwork.`);
  if (styled) issues.push(`${styled} passage(s) contain styling: original visual presentation is not restored.`);
  if (markup) issues.push(`${markup} passage(s) contain inline HTML markup: tags and layout are reduced to plain text in the static reader.`);
  if (dynamic) issues.push(`${dynamic} passage(s) may reference variables or dynamic links: only literal static links are supported.`);
  return {schema:'twine1-static-review-v1', format:'Twine 1 HTML', status:issues.length ? 'review-required' : 'static-subset', records:records.length, macroPassages:macros, scriptPassages:scripts, mediaPassages:media, stylePassages:styled, markupPassages:markup, dynamicPassages:dynamic, issues};
}

/** Reduce a Twine 1 passage body to readable plain prose for the static
 * reader. Macro invocations (<<timedinsert>>, <<if>>, ...) are markup, not
 * prose: the tags are removed while enclosed story text is kept, and the
 * caller records which passages lost timed/conditional behavior. Inline HTML
 * tags are reduced to plain text as the compatibility report already
 * discloses. Behavior is never executed; [[links]] are untouched here. */
export function cleanPassageText(text) {
  const removed = { macros: 0, tags: 0 };
  let out = String(text ?? '')
    .replace(/<<[\s\S]*?>>/g, () => { removed.macros++; return ''; })
    .replace(/<\/?[a-zA-Z][^>]*>/g, () => { removed.tags++; return ''; })
    .replace(/<!(?:[^>]*)>/g, () => { removed.tags++; return ''; })
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  return { text: out, removed };
}

export function importTwine1(html, doc = document) {
  if (typeof html !== 'string' || html.length > 2_000_000) throw new Error('Use a Twine 1 HTML file under 2 MB.');
  const template = doc.createElement('template');
  template.innerHTML = html;
  const store = template.content.querySelector('#storeArea, #store-area');
  if (!store) throw new Error('No historic Twine 1 storeArea found. This is not a SWF or HyperCard converter.');
  const records = [...store.children].filter(node => node.hasAttribute('tiddler'));
  const getText = node => (node?.textContent || '').replace(/\\([nst])/g, (_, c) => ({n:'\n', s:'\\', t:'\t'})[c]);
  const settings = getText(records.find(node => node.getAttribute('tiddler') === 'StorySettings'));
  if (/obfuscate\s*:\s*rot13/i.test(settings)) throw new Error('ROT13-obfuscated Twine stories are not supported. Export unobfuscated first.');
  const metadata = new Set(['StoryTitle','StoryAuthor','StorySubtitle','StorySettings','StoryMenu','StoryInit']);
  const warnings = [];
  const passages = [];
  const rawMacroPassages = [];
  for (const node of records) {
    const name = node.getAttribute('tiddler');
    if (metadata.has(name)) continue;
    if (/(^|\s)(script|stylesheet|Twine\.private|Twine\.image)(\s|$)/i.test(node.getAttribute('tags') || '')) {
      warnings.push('Skipped non-story passage: ' + name);
      continue;
    }
    const raw = getText(node);
    const cleaned = cleanPassageText(raw);
    if (cleaned.removed.macros) warnings.push(name + ': macro markup removed from the displayed text; timed or conditional behavior is not executed.');
    rawMacroPassages.push({title:name, text:raw});
    passages.push({title:name, text:cleaned.text, tags:(node.getAttribute('tags')||'').split(/\s+/).filter(Boolean), metadata:{...(node.getAttribute('twine-position')?{position:node.getAttribute('twine-position')}:{}),...(node.getAttribute('modifier')?{modifier:node.getAttribute('modifier')}:{})}});
  }
  const start = passages.findIndex(p => p.title === 'Start');
  if (start < 0) throw new Error('A supported Twine 1 story must contain a Start passage.');
  passages.unshift(...passages.splice(start, 1));
  const title = getText(records.find(node => node.getAttribute('tiddler') === 'StoryTitle')) || 'RESURRECTED TWINE STORY';
  const split = splitLongPassages(passages);
  // Full story graph: every passage becomes a panel, nothing is capped or
  // excerpted. fromPassages declines stories beyond the MAX_PANELS resource
  // guard with their exact size instead of truncating.
  const project = fromPassages(split.passages, title, 'Twine 1 historical HTML');
  const sourceAuthor = getText(records.find(node => node.getAttribute('tiddler') === 'StoryAuthor'));
  project.sourceNotes = (sourceAuthor ? 'Credits recorded in the source file (not independently verified): ' + sourceAuthor + '\n\n' : '') + 'Static-link adaptation made with Panelmancer. Original macros, scripts, styles and embedded media are not restored. Check the original source and add its URL, license or permission, and any further changes before sharing.';
  if (project.sourceNotes.length > 6000) throw new Error('Source credits exceed the 6,000-character notes limit. Nothing was imported; credits were not truncated.');
  project.compatibility = inspectTwine1(html, doc);
  project.compatibility.sourceGraph = sourceGraphFromProject(project);
  project.compatibility.preservation = preservationDiff(split.passages, project);
  // Macro detection reads the raw source text: the displayed panels are
  // cleaned of macro markup, but the preservation report must still name
  // exactly which source passages carried behavior the static reader cannot
  // execute.
  project.compatibility.preservation.macroPassagesNotExecuted = rawMacroPassages
    .filter(p => /<<[\s\S]*?>>/.test(p.text))
    .map(p => p.title);
  project.compatibility.sourceView = rawMacroPassages.map(p => ({title: p.title, raw: p.text.slice(0, 4000), macros: /<<[\s\S]*?>>/.test(p.text), dynamic: /\$[A-Za-z_]|\[\[[^\]]*\]\s*\[/.test(p.text)}));
  project.compatibility.passageMetadata = split.passages.map(p=>({title:p.title,tags:p.tags||[],metadata:p.metadata||{}}));
  project.warnings.unshift(...project.compatibility.issues);
  project.warnings.push(...warnings, ...split.warnings);
  const audit = auditProject(project);
  if (audit.omittedLinks.length) project.warnings.push(`${audit.omittedLinks.length} links lead to omitted passages; they are not broken in the source story.`);
  if (audit.broken.length) project.warnings.push(`Imported source contained ${audit.broken.length} unresolved ${audit.broken.length === 1 ? 'link' : 'links'}.`);
  return project;
}


const SYSTEM_PASSAGES = new Set([
  'StoryTitle','StoryAuthor','StorySubtitle','StorySettings','StoryMenu','StoryInit',
  'StoryData','StoryScript','StoryStylesheet','StoryCaption','StoryDescription',
  'StoryURL','StoryIFID','StoryBanner','StoryDisplayTitle','StoryShare','StoryInterface',
  'PassageHeader','PassageFooter','PassageReady','PassageDone','PassageInit'
]);

function externalStoryToProject(story, sourceFormat) {
  if(!story || !Array.isArray(story.passages)) throw new Error('The source parser did not return a valid story.');
  const all=story.passages.map(p=>({title:String(p.name||''),text:String(p.text||''),tags:Array.isArray(p.tags)?p.tags.map(String):[],metadata:p.metadata&&typeof p.metadata==='object'?p.metadata:{}}));
  const scriptPassages=all.filter(p=>p.tags.some(t=>/^script$/i.test(t))||p.title==='StoryScript');
  const stylePassages=all.filter(p=>p.tags.some(t=>/^stylesheet$/i.test(t))||p.title==='StoryStylesheet');
  const privatePassages=all.filter(p=>p.tags.some(t=>/^Twine\.private$/i.test(t)));
  const systemPassages=all.filter(p=>SYSTEM_PASSAGES.has(p.title));
  const twineImagePassages=all.filter(p=>p.tags.some(t=>/^Twine\.image$/i.test(t)));
  const markupPassages=all.filter(p=>story.inlineMarkupPassages?.includes(p.title));
  const mediaPassages=all.filter(p=>twineImagePassages.includes(p)||story.inlineMediaPassages?.includes(p.title)||/<(?:img|audio|video|iframe|object|embed)\b|data:image\//i.test(p.text));
  const dynamicPassages=all.filter(p=>/<<[\s\S]*?>>|\$[A-Za-z_]\w*|_[A-Za-z_]\w*|\((?:if|unless|set|put|link|click|go-to|display):/i.test(p.text));
  const excluded=new Set([...SYSTEM_PASSAGES,...scriptPassages.map(p=>p.title),...stylePassages.map(p=>p.title),...privatePassages.map(p=>p.title),...twineImagePassages.map(p=>p.title)]);
  const sourcePassages=all.filter(p=>p.title&&!excluded.has(p.title));
  if(!sourcePassages.length)throw new Error('No readable story passages were found.');
  const split=splitLongPassages(sourcePassages);
  const title=String(story.name||'').trim()&&story.name!=='Untitled Story'?story.name:(all.find(p=>p.title==='StoryTitle')?.text.trim()||'RESURRECTED INTERACTIVE STORY');
  const project=fromPassages(split.passages,title,sourceFormat+' imported with Extwee 2.4.3');
  const issues=[];
  if(scriptPassages.length||story.storyJavaScript)issues.push('Story JavaScript or script passages were not executed; only static text and literal links are restored.');
  if(stylePassages.length||story.storyStylesheet)issues.push('Original story stylesheets were not executed or restored.');
  if(mediaPassages.length)issues.push(mediaPassages.length+' passage(s) contain embedded media; those assets are not imported into the restored reader.');
  if(markupPassages.length)issues.push(markupPassages.length+' passage(s) contain inline HTML markup; tags and layout are reduced to plain text in the static reader.');
  if(privatePassages.length)issues.push(privatePassages.length+' private passage(s) were excluded from the public reading copy; their names and tags remain in the source archive.');
  if(systemPassages.length)issues.push(systemPassages.length+' system/interface passage(s) were excluded because their runtime placement is not reproduced in the static reader.');
  if(dynamicPassages.length)issues.push(dynamicPassages.length+' passage(s) contain macros or variables. Their dynamic behavior is not executed; review the preserved source text before sharing.');
  if(!story.start)issues.push('The source format did not declare a verified start passage; the first restored passage is used as the reader opening.');
  project.compatibility={
    schema:'story-preservation-review-v1',format:sourceFormat,
    status:issues.length?'review-required':'static-subset',
    records:all.length,macroPassages:dynamicPassages.length,privatePassages:privatePassages.length,systemPassages:systemPassages.length,markupPassages:markupPassages.length,
    scriptPassages:scriptPassages.length+(story.storyJavaScript?1:0),
    mediaPassages:mediaPassages.length,
    stylePassages:stylePassages.length+(story.storyStylesheet?1:0),
    dynamicPassages:dynamicPassages.length,issues,
    preservation:preservationDiff(split.passages,project),
    sourceGraph:sourceGraphFromProject(project),
    passageMetadata:split.passages.map(p=>({title:p.title,tags:p.tags||[],metadata:p.metadata||{}})),
    sourceView:split.passages.map(p=>({title:p.title,raw:String(p.text||'').slice(0,4000),macros:/<<[\s\S]*?>>/.test(p.text),dynamic:/<<[\s\S]*?>>|\$[A-Za-z_]\w*|_[A-Za-z_]\w*|\((?:if|unless|set|put|link|click|go-to|display):/i.test(p.text)})),
    excludedPassageMetadata:all.filter(p=>excluded.has(p.title)).map(p=>({title:p.title,tags:p.tags||[],metadata:p.metadata||{},reason:privatePassages.includes(p)?'private':twineImagePassages.includes(p)?'media':scriptPassages.includes(p)?'script':stylePassages.includes(p)?'stylesheet':SYSTEM_PASSAGES.has(p.title)?'system':'excluded'}))
  };
  project.warnings.unshift(...issues,...split.warnings);
  if(story.start&&!excluded.has(story.start)){
    const start=project.panels.find(p=>p.title===story.start);
    if(start){const index=project.panels.indexOf(start);if(index>0)project.panels.unshift(...project.panels.splice(index,1));}
  }
  return project;
}

function decodeTwineEntities(value){
 return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp|mdash|ndash|lsquo|rsquo|ldquo|rdquo|hellip|copy|reg|trade);/gi,(entity,code)=>{
  if(code[0]==='#'){
   const n=code[1]?.toLowerCase()==='x'?parseInt(code.slice(2),16):parseInt(code.slice(1),10);
   try{return Number.isFinite(n)&&n>=0&&n<=0x10ffff?String.fromCodePoint(n):entity;}catch{return entity;}
  }
  return ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:'\u00a0',mdash:'\u2014',ndash:'\u2013',lsquo:'\u2018',rsquo:'\u2019',ldquo:'\u201c',rdquo:'\u201d',hellip:'\u2026',copy:'\u00a9',reg:'\u00ae',trade:'\u2122'})[code.toLowerCase()]??entity;
 });
}
/** Recover passage text from the original HTML without mistaking <<macros>> for HTML tags. */
function restoreTwine2PassageText(html,story){
 const blocks=new Map(),markupNames=[],mediaNames=[],pattern=/<tw-passagedata\b([^>]*)>([\s\S]*?)<\/tw-passagedata>/gi;
 let match;
 while((match=pattern.exec(html))){
  const attr=match[1],nameMatch=/\bname\s*=\s*(["'])(.*?)\1/i.exec(attr);
  if(!nameMatch)continue;
  const name=decodeTwineEntities(nameMatch[2]);
  const markupSource=match[2].replace(/<<[\s\S]*?>>/g,'');
  if(/<(?:\/?[a-z][a-z0-9:-]*|!doctype)\b[^>]*>/i.test(markupSource))markupNames.push(name);
  if(/<(?:img|audio|video|iframe|object|embed)\b|data:image\//i.test(markupSource))mediaNames.push(name);
  const macros=[];
  const protectedBody=match[2].replace(/<<[\s\S]*?>>/g,token=>{
   const marker='\u0000PANELMANCER_MACRO_'+macros.length+'\u0000';
   macros.push(token);return marker;
  });
  let text;
  if(typeof DOMParser!=='undefined'){
   const inert=new DOMParser().parseFromString(protectedBody,'text/html');
   text=inert.body?.textContent||inert.documentElement?.textContent||'';
  }else{
   text=decodeTwineEntities(protectedBody.replace(/<[^>]*>/g,''));
  }
  text=text.replace(/\u0000PANELMANCER_MACRO_(\d+)\u0000/g,(_,index)=>macros[Number(index)]??'');
  if(!blocks.has(name))blocks.set(name,text);
 }
 for(const passage of story.passages||[]){
  if(blocks.has(passage.name))passage.text=blocks.get(passage.name);
 }
 story.inlineMarkupPassages=markupNames;
 story.inlineMediaPassages=mediaNames;
 return story;
}

/** Parse a human-readable Twee 3 source file with the MIT-licensed Extwee parser. */
export function importTwee3(source) {
  if(typeof source!=='string'||source.length>2_000_000)throw new Error('Use a Twee 3 source file under 2 MB.');
  const normalized=source.replace(/^\uFEFF/,'');
  if(!/^\s*::\s*\S/m.test(normalized))throw new Error('No Twee 3 passage header found.');
  const parser=globalThis.Extwee?.parseTwee;
  if(typeof parser!=='function')throw new Error('The bundled Extwee Twee 3 parser is unavailable.');
  return externalStoryToProject(parser(normalized),'Twee 3');
}

/** Parse Twine 2 HTML while preserving a static, explicitly reviewed subset. */
export function importTwine2HTML(html) {
  if(typeof html!=='string'||html.length>5_000_000)throw new Error('Use a Twine 2 HTML file under 5 MB.');
  const parser=globalThis.Extwee?.parseTwine2HTML;
  if(typeof parser!=='function')throw new Error('The bundled Extwee Twine 2 parser is unavailable.');
  const story=parser(html);
  if(!story?.passages?.length)throw new Error('No Twine 2 passages were found.');
  restoreTwine2PassageText(html,story);
  return externalStoryToProject(story,'Twine 2 HTML');
}
