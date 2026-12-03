export const KEY = 'kiroween.panelmancer.v2';
export const demo = {
  title: 'THE LAST BROADCAST',
  panels: [
    { id: 'p1', title: 'The signal returned.', text: 'They said the relay station had been silent for a hundred years. Tonight, it spoke her name.', image: 'assets/relay.svg', effect: 'float', hotspot: {x: 74, y: 28, label: 'Follow the signal', target: 'p2'} },
    { id: 'p2', title: 'A door that remembers.', text: 'The terminal glowed with a recording nobody had left behind. It was waiting for a choice.', image: 'assets/terminal.svg', effect: 'pulse', hotspot: {x: 52, y: 38, label: 'Open the recording', target: 'p3'} },
    { id: 'p3', title: 'An echo of tomorrow.', text: 'The voice belonged to her. Yet its final words had not been spoken.', image: 'assets/echo.svg', effect: 'flicker', hotspot: {x: 50, y: 36, label: 'Choose the dawn', target: 'p4'} },
    { id: 'p4', title: 'You are the transmission.', text: 'Every forgotten story can be brought back. You only need someone to listen.', image: 'assets/dawn.svg', effect: 'float', hotspot: null }
  ]
};
export function safeImage(value) {
  if (typeof value !== 'string') return 'assets/relay.svg';
  if (/^assets\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(svg|png|jpe?g|webp|avif)$/.test(value) && !value.includes('..')) return value;
  if (value.length <= 3000000 && /^data:image\/(png|jpeg|webp|avif);base64,[a-zA-Z0-9+/=\s]+$/.test(value)) return value;
  return 'assets/relay.svg';
}
export function panelEdges(panel) {
  return [
    ...(Array.isArray(panel?.links) ? panel.links : []).map((link, index) => ({ link, linkIndex: index, kind: 'choice' })),
    ...(panel?.hotspot ? [{ link: panel.hotspot, linkIndex: -1, kind: 'hotspot' }] : [])
  ];
}

/**
 * Resource guard for in-browser editing, local saves and offline export.
 * Full story graphs are supported up to this many panels; larger inputs are
 * declined with their exact size instead of being truncated.
 */
export const MAX_PANELS = 500;
export const MAX_LINKS = 16;
export const MAX_BEHAVIOR_RULES = 32;
export const MAX_RULES_PER_PANEL = 4;
const FLAG_PATTERN = /^[A-Za-z_][A-Za-z0-9_]{0,23}$/;

/** Stable, non-cryptographic text fingerprint for source/restored comparisons. */
export function textFingerprint(value) {
  const text = String(value ?? '');
  let a = 0x811c9dc5, b = 0x01000193;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 16777619);
    b = Math.imul(b ^ code, 2246822519);
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

/** Compact, persistable snapshot of the source graph as restored at import.
 * Full source text stays in sourceView/the original file; this records exact
 * passage names, text fingerprints and link targets for later proof. */
export function sourceGraphFromProject(project) {
  const panels = Array.isArray(project?.panels) ? project.panels : [];
  const titleById = new Map(panels.map(panel => [panel.id, panel.title]));
  return {
    passages: panels.map(panel => ({
      title: String(panel.sourceTitle || panel.title).slice(0, 160),
      textHash: textFingerprint(panel.text),
      links: (Array.isArray(panel.links) ? panel.links : []).slice(0, MAX_LINKS).map(link => {
        const target = String(link.target || '');
        const missing = target.startsWith('missing:');
        return {
          label: String(link.label || 'Continue').slice(0, 100),
          target: missing ? target.slice(8, 168) : String(titleById.get(target) || target).slice(0, 160),
          missing
        };
      })
    }))
  };
}

function behaviorBranch(raw, panelIds, ruleLabel, branchName) {
  if (raw == null) return { text: '', target: '' };
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`Rule "${ruleLabel}" ${branchName} must be an object with text and an optional target.`);
  const text = String(raw.text ?? '');
  if (text.length > 2000) throw new Error(`Rule "${ruleLabel}" ${branchName} text exceeds 2,000 characters. Shorten it; nothing was truncated.`);
  const target = String(raw.target ?? '');
  if (target && !panelIds.has(target)) throw new Error(`Rule "${ruleLabel}" ${branchName} points to an unknown panel. Choose an existing panel or leave the target empty.`);
  return { text, target };
}

/** Bounded, declarative editorial behavior. No expressions, scripts or eval. */
export function validateBehaviorRules(input, panels) {
  if (input == null) return [];
  if (!Array.isArray(input)) throw new Error('Behavior rules must be an array.');
  if (input.length > MAX_BEHAVIOR_RULES) throw new Error(`A project can hold at most ${MAX_BEHAVIOR_RULES} behavior rules. Nothing was imported.`);
  const panelIds = new Set((panels || []).map(panel => panel.id));
  const ids = new Set(), perPanel = new Map(), rules = [];
  input.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`Behavior rule ${index + 1} is invalid.`);
    const id = String(raw.id || `rule-${index + 1}`).slice(0, 40);
    if (ids.has(id)) throw new Error(`Behavior rule ids must be unique; "${id}" is repeated.`);
    ids.add(id);
    const panelId = String(raw.panelId || '');
    if (!panelIds.has(panelId)) throw new Error(`Behavior rule "${id}" points to an unknown panel. Nothing was imported.`);
    const count = (perPanel.get(panelId) || 0) + 1;
    if (count > MAX_RULES_PER_PANEL) throw new Error(`A panel can hold at most ${MAX_RULES_PER_PANEL} behavior rules. Nothing was imported.`);
    perPanel.set(panelId, count);
    const flag = String(raw.flag || '');
    if (!FLAG_PATTERN.test(flag)) throw new Error(`Behavior rule "${id}" needs a boolean flag name of 1–24 letters, digits or underscores, starting with a letter or underscore.`);
    const label = String(raw.label || '').trim().slice(0, 120);
    if (!label) throw new Error(`Behavior rule "${id}" needs a short label.`);
    rules.push({
      id, panelId, flag, label,
      ifTrue: behaviorBranch(raw.ifTrue, panelIds, label, 'true path'),
      ifFalse: behaviorBranch(raw.ifFalse, panelIds, label, 'false path'),
      editorial: true
    });
  });
  return rules;
}
// Known Panelmancer Rebirth family schemas carry source evidence, review
// state and art credits that this legacy importer cannot represent. Reject
// them before any field mapping: the importer would otherwise accept the
// file, drop that metadata silently, and replace the user's current project.
const REBIRTH_FAMILY_SCHEMA = /^panelmancer-(rebirth|book|illustrated-edition)-/;

export function validateProject(input) {
  if (input && typeof input.schema === 'string' && REBIRTH_FAMILY_SCHEMA.test(input.schema)) {
    throw new Error(`This file is a ${input.schema} project from Panelmancer Rebirth (Book Studio). Importing it here would silently drop its source evidence and review state, so nothing was imported and your current project is unchanged. Open it in Book Studio (panelmancer/rebirth/) instead.`);
  }
  if (!input || !Array.isArray(input.panels) || input.panels.length < 1 || input.panels.length > MAX_PANELS) throw new Error(`Choose a comic with 1–${MAX_PANELS} panels (resource guard for browser editing and export).`);
  if (input.sourceNotes != null && typeof input.sourceNotes !== 'string') throw new Error('Source and attribution notes must be plain text.');
  const sourceNotes = input.sourceNotes || '';
  if (sourceNotes.length > 6000) throw new Error('Source and attribution notes exceed 6,000 characters. Shorten them before import; credits were not truncated.');
  const ids = new Set();
  const panels = input.panels.map((raw, index) => {
    if (!raw || typeof raw !== 'object') throw new Error('Invalid panel.');
    const id = String(raw.id || `p${index + 1}`).slice(0, 80);
    if (ids.has(id)) throw new Error('Panel IDs must be unique.');
    ids.add(id);
    const text = String(raw.text || '');
    if (text.length > 8000) throw new Error('A passage exceeds 8,000 characters. Split it before importing; text was not truncated.');
    if (Array.isArray(raw.links) && raw.links.length > 16) throw new Error(`Panel "${id}" has ${raw.links.length} links; the per-panel limit is 16. Nothing was imported - links are never silently dropped.`);
    const links = Array.isArray(raw.links) ? raw.links.map(link => ({ label: String(link.label || 'Continue').slice(0, 100), target: String(link.target || '').slice(0, 160), ...(typeof link.repair?.from === 'string' && link.repair.from.startsWith('missing:') ? { repair: { from: link.repair.from.slice(0, 160) } } : {}) })) : [];
    return {
      id, title: String(raw.title || 'Untitled panel').slice(0, 110), text,
      ...(raw.sourceTitle ? {sourceTitle: String(raw.sourceTitle).slice(0, 160)} : {}),
      tags: Array.isArray(raw.tags) ? raw.tags.slice(0, 64).map(tag => String(tag).slice(0, 100)) : [],
      metadata: raw.metadata && typeof raw.metadata === 'object' && !Array.isArray(raw.metadata) ? raw.metadata : {},
      image: safeImage(raw.image), effect: ['float', 'pulse', 'flicker', 'none'].includes(raw.effect) ? raw.effect : 'none', links,
      hotspot: raw.hotspot && typeof raw.hotspot === 'object' ? {
        x: Math.max(5, Math.min(95, Number(raw.hotspot.x) || 50)),
        y: Math.max(5, Math.min(80, Number(raw.hotspot.y) || 40)),
        label: String(raw.hotspot.label || 'Continue').slice(0, 100), target: String(raw.hotspot.target || '').slice(0, 80)
      } : null
    };
  });
  panels.forEach(p => { if (p.hotspot && !ids.has(p.hotspot.target)) p.hotspot = null; });
  const rawExcerpt = input.excerpt && typeof input.excerpt === 'object' ? input.excerpt : null;
  const excerpt = rawExcerpt && Number(rawExcerpt.total) > 0 ? {
    total: Math.floor(Number(rawExcerpt.total)), kept: Math.floor(Number(rawExcerpt.kept) || panels.length),
    omittedTargets: Array.isArray(rawExcerpt.omittedTargets) ? rawExcerpt.omittedTargets.slice(0, 10000).map(t => String(t).slice(0, 160)) : []
  } : null;
  const behaviorRules = validateBehaviorRules(input.behaviorRules, panels);
  return {
    schema: 'panelmancer-v2', title: String(input.title || 'Untitled comic').slice(0, 80), panels,
    provenance: String(input.provenance || 'Original Panelmancer project').slice(0, 200),
    sourceNotes,
    behaviorRules,
    warnings: Array.isArray(input.warnings) ? input.warnings.slice(0, 50).map(x => String(x).slice(0, 220)) : [],
    ...(['twine1-static-review-v1','story-preservation-review-v1'].includes(input.compatibility?.schema) ? {compatibility: {
      schema: input.compatibility.schema,
      format: String(input.compatibility.format || (input.compatibility.schema === 'twine1-static-review-v1' ? 'Twine 1 HTML' : 'Interactive fiction')).slice(0,80),
      status: input.compatibility.status === 'review-required' ? 'review-required' : 'static-subset',
      ...Object.fromEntries(['records','macroPassages','scriptPassages','mediaPassages','stylePassages','dynamicPassages','privatePassages','systemPassages','markupPassages'].map(key => [key, Math.min(10000, Math.max(0, Math.floor(Number(input.compatibility[key]) || 0)))])),
      issues: Array.isArray(input.compatibility.issues) ? input.compatibility.issues.slice(0, 10).map(x => String(x).slice(0, 300)) : [],
      ...(Array.isArray(input.compatibility.passageMetadata) ? {passageMetadata: input.compatibility.passageMetadata.slice(0,MAX_PANELS).map(item=>({title:String(item.title||'').slice(0,160),tags:Array.isArray(item.tags)?item.tags.slice(0,64).map(x=>String(x).slice(0,100)):[],metadata:item.metadata&&typeof item.metadata==='object'&&!Array.isArray(item.metadata)?item.metadata:{}}))} : {}),
      ...(Array.isArray(input.compatibility.excludedPassageMetadata) ? {excludedPassageMetadata: input.compatibility.excludedPassageMetadata.slice(0,MAX_PANELS).map(item=>({title:String(item.title||'').slice(0,160),tags:Array.isArray(item.tags)?item.tags.slice(0,64).map(x=>String(x).slice(0,100)):[],metadata:item.metadata&&typeof item.metadata==='object'&&!Array.isArray(item.metadata)?item.metadata:{},reason:['private','media','script','stylesheet','system','excluded'].includes(item.reason)?item.reason:'excluded'}))} : {}),
      ...(/^[a-f0-9]{64}$/.test(String(input.compatibility.sourceSha256 || '')) ? {sourceSha256: String(input.compatibility.sourceSha256)} : {}),
      ...(Array.isArray(input.compatibility.sourceView) ? {sourceView: input.compatibility.sourceView.slice(0,MAX_PANELS).map(item=>({title:String(item.title||'').slice(0,160),raw:String(item.raw||'').slice(0,4000),macros:item.macros===true,dynamic:item.dynamic===true}))} : {}),
      ...(Array.isArray(input.compatibility.sourceGraph?.passages) ? {sourceGraph: {passages: input.compatibility.sourceGraph.passages.slice(0,MAX_PANELS).map(item=>({title:String(item.title||'').slice(0,160),textHash:/^[a-f0-9]{16}$/.test(String(item.textHash||''))?String(item.textHash):'',links:Array.isArray(item.links)?item.links.slice(0,MAX_LINKS).map(link=>({label:String(link.label||'').slice(0,100),target:String(link.target||'').slice(0,160),missing:link.missing===true})):[]}))}} : {}),
      ...(input.compatibility.preservation && typeof input.compatibility.preservation === 'object' ? {preservation: {
        sourcePassages: Math.max(0,Math.floor(Number(input.compatibility.preservation.sourcePassages)||0)),
        restoredPassages: Math.max(0,Math.floor(Number(input.compatibility.preservation.restoredPassages)||0)),
        sourceStaticLinks: Math.max(0,Math.floor(Number(input.compatibility.preservation.sourceStaticLinks)||0)),
        restoredStaticLinks: Math.max(0,Math.floor(Number(input.compatibility.preservation.restoredStaticLinks)||0)),
        preservedLinks: Math.max(0,Math.floor(Number(input.compatibility.preservation.preservedLinks)||0)),
        omittedPassages: Array.isArray(input.compatibility.preservation.omittedPassages)?input.compatibility.preservation.omittedPassages.slice(0,500).map(x=>String(x).slice(0,160)):[],
        missingLinks: Array.isArray(input.compatibility.preservation.missingLinks)?input.compatibility.preservation.missingLinks.slice(0,500):[],
        addedOrChangedLinks: Array.isArray(input.compatibility.preservation.addedOrChangedLinks)?input.compatibility.preservation.addedOrChangedLinks.slice(0,500):[],
        unresolvedSourceLinks: Array.isArray(input.compatibility.preservation.unresolvedSourceLinks)?input.compatibility.preservation.unresolvedSourceLinks.slice(0,500):[],
        macroPassagesNotExecuted: Array.isArray(input.compatibility.preservation.macroPassagesNotExecuted)?input.compatibility.preservation.macroPassagesNotExecuted.slice(0,500).map(x=>String(x).slice(0,160)):[],
        exactStaticGraph: input.compatibility.preservation.exactStaticGraph===true
      }} : {})
    }} : {}),
    ...(excerpt ? { excerpt } : {})
  };
}
export function fromPassages(passages, title = 'RESURRECTED STORY CARDS', provenance = 'Twee-style text cards') {
  if (!passages.length) throw new Error('Use at least 1 story passage.');
  if (passages.length > MAX_PANELS) throw new Error(`This story has ${passages.length} passages after long-passage splitting; the current resource guard is ${MAX_PANELS}. Nothing was imported - the story is never truncated.`);
  const names = new Map();
  passages.forEach((passage, i) => {
    if (!passage.title || names.has(passage.title)) throw new Error('Passage names must be nonempty and unique.');
    names.set(passage.title, 'legacy-' + (i + 1));
  });
  const warnings = [];
  const panels = passages.map((passage, i) => {
    const links = [];
    const text = passage.text.replace(/\[\[([^\]]+)\]\]/g, (_, raw) => {
      let label = raw.trim(), target = label;
      if (raw.includes('->')) [label, target] = raw.split('->', 2);
      else if (raw.includes('<-')) [target, label] = raw.split('<-', 2);
      else if (raw.includes('|')) [label, target] = raw.split('|', 2);
      label = label.trim(); target = target.trim();
      links.push({ label, target: names.get(target) || 'missing:' + target });
      return label;
    }).trim();
    const onlyLinks = !/[\p{L}\p{N}]/u.test(passage.text.replace(/\[\[([^\]]+)\]\]/g, ''));
    if (/<<[\s\S]*?>>/.test(passage.text)) warnings.push(`${passage.title}: macros are preserved as text, not executed.`);
    if (links.length > 16) throw new Error(`${passage.title} has ${links.length} outgoing links; the per-panel limit is 16. Nothing was imported - links are never silently dropped.`);
    const first = links.find(link => !link.target.startsWith('missing:'));
    return {
      id: names.get(passage.title), title: passage.title, sourceTitle: passage.title, text: onlyLinks ? '' : text,
      tags: Array.isArray(passage.tags) ? passage.tags : [], metadata: passage.metadata && typeof passage.metadata === 'object' ? passage.metadata : {}, links,
      image: ['assets/relay.svg', 'assets/terminal.svg', 'assets/echo.svg', 'assets/dawn.svg'][i % 4], effect: 'none',
      hotspot: first ? { x: 70, y: 28, label: first.label, target: first.target } : null
    };
  });
  return validateProject({ title, panels, provenance, warnings });
}
/**
 * Cap a large story to the panel limit in reading order. The caller moves the
 * Start passage to the front first, so the opening panel stays the story
 * opening. Kept passages are untouched; only the tail is omitted, and the
 * omission count is returned for a disclosure warning.
 */
export function capReadingOrder(passages, max = 24) {
  if (!Array.isArray(passages) || max < 1) throw new Error('capReadingOrder needs a passage array and a positive limit.');
  return { passages: passages.slice(0, max), omitted: Math.max(0, passages.length - max) };
}
/**
 * Split passages over the 8,000-character panel limit at paragraph boundaries.
 * Source order and link identity are preserved: the first fragment keeps the
 * original title so existing [[links]] still resolve, later fragments are
 * titled "Title (cont. k/n)", and fragments are chained with clearly labeled
 * [[Continue]] links. Nothing is truncated or dropped; splitting is recorded
 * in warnings. If the result still violates a limit, validation fails as before.
 */
export function splitLongPassages(passages, limit = 8000) {
  if (!Number.isInteger(limit) || limit <= 500 || limit > 8000) throw new Error('Split limit must be an integer from 501 to 8,000.');
  const warnings = [], out = [];
  const taken = new Set(passages.map(p => p.title));
  const contTitle = (base, k, n) => {
    let title = `${base} (cont. ${k}/${n})`;
    while (taken.has(title)) title += "'";
    // fromPassages retains literal targets up to 160 characters. Do not create
    // a continuation route that its own importer would truncate or reinterpret.
    if (title.length > 160 || /\]|->|<-|\|/.test(title)) throw new Error('Continuation title cannot be represented as a literal story link. Shorten or rename the passage; nothing was truncated.');
    taken.add(title);
    return title;
  };
  for (const passage of passages) {
    const text = String(passage.text || '');
    if (text.length <= limit) { out.push(passage); continue; }
    const budget = limit - 500;
    // Token recognition deliberately matches fromPassages. Treat the entire
    // token as indivisible, including any internal paragraph whitespace.
    const tokens = [...text.matchAll(/\[\[([^\]]+)\]\]/g)].map(m => ({start: m.index, end: m.index + m[0].length}));
    if (tokens.some(t => t.end - t.start > budget)) throw new Error('An indivisible literal link exceeds the split budget. Shorten the link before importing; nothing was truncated.');
    const inside = pos => tokens.find(t => t.start < pos && pos < t.end);
    const fragments = [];
    let pos = 0;
    while (text.length - pos > budget) {
      const ceiling = pos + budget;
      let cut = ceiling, next = ceiling;
      // Prefer complete paragraph boundaries outside tokens, then newlines.
      const prefix = text.slice(pos, ceiling + 1);
      const breaks = [...prefix.matchAll(/\n\s*\n+/g)].filter(m => m.index > 0 && !inside(pos + m.index) && !inside(pos + m.index + m[0].length));
      const paragraph = breaks.at(-1);
      if (paragraph) { cut = pos + paragraph.index; next = cut + paragraph[0].length; }
      else {
        const newline = text.lastIndexOf('\n', ceiling);
        if (newline > pos + budget * 0.5 && !inside(newline)) { cut = newline; next = newline + 1; }
        const token = inside(cut);
        if (token) { cut = token.start; next = cut; }
      }
      // A token beginning at pos always fits budget, so a non-progressing cut
      // indicates invalid input rather than permission to drop text.
      if (cut <= pos) throw new Error('Unable to split a literal link safely; nothing was truncated.');
      const fragment = text.slice(pos, cut).trim();
      if (fragment) fragments.push(fragment);
      pos = next;
    }
    const tail = text.slice(pos).trim();
    if (tail) fragments.push(tail);
    if (fragments.length <= 1) { out.push(passage); continue; }
    const n = fragments.length;
    const titles = [passage.title, ...Array.from({length: n - 1}, (_, i) => contTitle(passage.title, i + 2, n))];
    fragments.forEach((frag, i) => {
      const chained = i < n - 1 ? `${frag}\n\n[[Continue->${titles[i + 1]}]]` : frag;
      if (chained.length > limit) throw new Error('Continuation markup exceeds the panel limit; nothing was truncated.');
      out.push({title: titles[i], text: chained, tags: Array.isArray(passage.tags) ? [...passage.tags] : [], metadata: passage.metadata && typeof passage.metadata === 'object' ? {...passage.metadata} : {}});
    });
    warnings.push(`'${passage.title}' (${text.length} chars) split into ${n} parts at paragraph boundaries where available (otherwise safe text boundaries) to fit the ${limit}-character panel limit; part order and story links preserved, 'Continue' links added between parts.`);
  }
  return {passages: out, warnings};
}

/** Text import is a documented interchange path, not a Flash/HyperCard converter. */
export function parseLegacyScript(source) {
  if (typeof source !== 'string' || source.length > 200000 || !/^::\s*\S/m.test(source)) throw new Error('Use :: titled cards or passage headings in a text story under 200 KB.');
  const raw = source.split(/^::\s*/gm).filter(x => x.trim()).map(chunk => {
    const [heading, ...lines] = chunk.split(/\r?\n/);
    return { title: heading.trim(), text: lines.join('\n').trim() };
  });
  const { passages, warnings } = splitLongPassages(raw);
  const project = fromPassages(passages);
  project.warnings.push(...warnings);
  return project;
}
/** Compare the source passage graph with its static restored graph.
 * This is a preservation report, not a runtime-equivalence claim.
 */
export function preservationDiff(sourcePassages, project) {
  if(!Array.isArray(sourcePassages)||!project||!Array.isArray(project.panels))
    throw new Error('Provide source passages and a restored project.');
  const sourceNames=sourcePassages.map(p=>String(p.title||''));
  if(sourceNames.some(x=>!x)||new Set(sourceNames).size!==sourceNames.length)
    throw new Error('Source passage titles must be nonempty and unique.');
  const sourceSet=new Set(sourceNames),panelByTitle=new Map(project.panels.map(p=>[p.title,p]));
  const sourceEdges=[];
  for(const passage of sourcePassages){
    const matches=[...String(passage.text||'').matchAll(/\[\[([^\]]+)\]\]/g)];
    for(const match of matches){
      const raw=match[1];let label=raw.trim(),target=label;
      if(raw.includes('->'))[label,target]=raw.split('->',2);
      else if(raw.includes('<-'))[target,label]=raw.split('<-',2);
      else if(raw.includes('|'))[label,target]=raw.split('|',2);
      sourceEdges.push({from:passage.title,label:label.trim(),target:target.trim(),supported:sourceSet.has(target.trim())});
    }
  }
  const restoredEdges=[];
  for(const panel of project.panels)for(const link of panel.links||[]){
    restoredEdges.push({from:panel.title,label:link.label,target:link.target});
  }
  const expected=new Set(sourceEdges.filter(e=>e.supported).map(e=>JSON.stringify([e.from,e.label,e.target])));
  const restored=new Set(restoredEdges.map(e=>JSON.stringify([e.from,e.label,project.panels.find(p=>p.id===e.target)?.title||e.target])));
  const missing=[...expected].filter(x=>!restored.has(x)).map(x=>JSON.parse(x));
  const extra=[...restored].filter(x=>!expected.has(x)).map(x=>JSON.parse(x));
  const sourceOnly=sourceEdges.filter(e=>!e.supported);
  const restoredTitles=new Set(project.panels.map(p=>p.title));
  const omittedPassages=sourceNames.filter(x=>!restoredTitles.has(x));
  const unsupportedMacros=sourcePassages.filter(p=>/<<[\s\S]*?>>/.test(String(p.text||''))).map(p=>p.title);
  return {
    sourcePassages:sourceNames.length,
    restoredPassages:project.panels.length,
    omittedPassages,
    sourceStaticLinks:sourceEdges.filter(e=>e.supported).length,
    restoredStaticLinks:restoredEdges.length,
    preservedLinks:expected.size-missing.length,
    missingLinks:missing,
    addedOrChangedLinks:extra,
    unresolvedSourceLinks:sourceOnly,
    macroPassagesNotExecuted:unsupportedMacros,
    exactStaticGraph:omittedPassages.length===0&&missing.length===0&&extra.length===0&&sourceOnly.length===0
  };
}

export function auditProject(project) {
  const ids = new Set(project.panels.map(p => p.id)), reached = new Set(), broken = [], omittedLinks = [];
  const omittedTargets = new Set((project.excerpt && project.excerpt.omittedTargets) || []);
  const edges = panel => panelEdges(panel);
  for (const panel of project.panels) for (const {link, linkIndex} of edges(panel)) {
    if (!ids.has(link.target)) {
      const entry = { from: panel.title, label: link.label, target: link.target, panelId: panel.id, ...(linkIndex >= 0 ? {linkIndex} : {}) };
      const missingTitle = String(link.target).startsWith('missing:') ? String(link.target).slice(8) : null;
      if (missingTitle && omittedTargets.has(missingTitle)) omittedLinks.push(entry); else broken.push(entry);
    }
  }
  const walk = id => {
    if (reached.has(id)) return;
    const panel = project.panels.find(p => p.id === id); if (!panel) return;
    reached.add(id); edges(panel).forEach(({link}) => walk(link.target));
  };
  walk(project.panels[0]?.id);
  return { broken, omittedLinks, unreachable: project.panels.filter(p => !reached.has(p.id)).map(p => p.title), endings: project.panels.filter(p => !edges(p).length).map(p => p.title), passageCount: project.panels.length };
}
/** Layered story-graph layout for the route map: BFS depth from the opening
 * panel, one row per depth, unreachable panels in their own row, and one row
 * of missing link targets. Pure data; rendering lives in the editor. */
export function storyGraph(project) {
  if (!project || !Array.isArray(project.panels) || !project.panels.length) throw new Error('Provide a project with panels.');
  const audit = auditProject(project);
  const byId = new Map(project.panels.map(p => [p.id, p]));
  const edgesOf = p => panelEdges(p).map(edge => edge.link);
  const depth = new Map([[project.panels[0].id, 0]]);
  const queue = [project.panels[0].id];
  while (queue.length) {
    const id = queue.shift();
    const panel = byId.get(id);
    if (!panel) continue;
    for (const link of edgesOf(panel)) {
      if (byId.has(link.target) && !depth.has(link.target)) {
        depth.set(link.target, depth.get(id) + 1);
        queue.push(link.target);
      }
    }
  }
  const reachedRows = depth.size ? Math.max(...depth.values()) + 1 : 0;
  const nodes = [];
  const laneCount = new Map();
  const place = (node, row) => {
    const lane = laneCount.get(row) || 0;
    laneCount.set(row, lane + 1);
    nodes.push({ ...node, depth: row, lane });
  };
  for (const p of project.panels) if (depth.has(p.id)) place({ id: p.id, title: p.title, ending: !edgesOf(p).length }, depth.get(p.id));
  const unreachableRow = reachedRows;
  for (const p of project.panels) if (!depth.has(p.id)) place({ id: p.id, title: p.title, ending: !edgesOf(p).length, unreachable: true }, unreachableRow);
  const edges = [];
  const seenEdges = new Set();
  const pushEdge = edge => { const key = edge.from + '>' + edge.to + (edge.broken ? '!' : ''); if (!seenEdges.has(key)) { seenEdges.add(key); edges.push(edge); } };
  const missing = new Map();
  for (const p of project.panels) for (const link of edgesOf(p)) {
    if (byId.has(link.target)) pushEdge({ from: p.id, to: link.target, broken: false });
    else {
      if (!missing.has(link.target)) missing.set(link.target, { id: link.target, title: String(link.target).replace(/^missing:/, ''), missing: true });
      pushEdge({ from: p.id, to: link.target, broken: true });
    }
  }
  const missingRow = unreachableRow + (audit.unreachable.length ? 1 : 0);
  for (const node of missing.values()) place(node, missingRow);
  return {
    nodes, edges,
    rows: laneCount.size ? Math.max(...laneCount.keys()) + 1 : 0,
    maxLanes: laneCount.size ? Math.max(...laneCount.values()) : 0,
    audit: { broken: audit.broken.length, omittedLinks: audit.omittedLinks.length, unreachable: audit.unreachable.length, endings: audit.endings.length }
  };
}

/**
 * In-editor branch repair. The preservation report, warnings and route map
 * flag unresolved choices; these helpers are the supported way to fix them.
 * They mutate the project the same way the other editor actions do and keep
 * the import-time bounds: 16 choices per panel, 100-character labels,
 * 160-character targets. Nothing is silently dropped or truncated beyond the
 * documented field limits.
 */
function linkList(project, panelId) {
  const panel = (project && Array.isArray(project.panels) ? project.panels : []).find(p => p.id === panelId);
  if (!panel) throw new Error('Choose an existing panel before editing its choices.');
  if (!Array.isArray(panel.links)) panel.links = [];
  return panel.links;
}
const cleanLinkLabel = value => String(value ?? '').trim().slice(0, 100);
const cleanLinkTarget = value => String(value ?? '').trim().slice(0, 160);

export function addLink(project, panelId, label, target) {
  const links = linkList(project, panelId);
  if (links.length >= MAX_LINKS) throw new Error(`This panel already has ${links.length} choices; the per-panel limit is ${MAX_LINKS}. Nothing was added - choices are never silently dropped.`);
  const link = { label: cleanLinkLabel(label) || 'Continue', target: cleanLinkTarget(target) };
  if (!link.target) throw new Error('A choice needs a destination panel.');
  links.push(link);
  return link;
}

export function updateLink(project, panelId, index, patch = {}) {
  const links = linkList(project, panelId);
  const link = links[index];
  if (!link) throw new Error('That choice no longer exists.');
  if ('label' in patch) link.label = cleanLinkLabel(patch.label) || 'Continue';
  if ('target' in patch) {
    const target = cleanLinkTarget(patch.target);
    if (!target) throw new Error('A choice needs a destination panel.');
    link.target = target;
  }
  return link;
}

export function removeLink(project, panelId, index) {
  const links = linkList(project, panelId);
  if (!links[index]) throw new Error('That choice no longer exists.');
  return links.splice(index, 1)[0];
}

/** Reversible repair: point a link whose target is missing in the source at a real panel. The original target is kept so the repair can be undone. */
export function repairLink(project, panelId, index, targetId) {
  const links = linkList(project, panelId);
  const link = links[index];
  if (!link) throw new Error('That choice no longer exists.');
  if (!String(link.target).startsWith('missing:')) throw new Error('Only a choice that points at a missing passage can be repaired.');
  if (!project.panels.some(p => p.id === targetId)) throw new Error('Pick a panel that exists in this story.');
  link.repair = { from: link.target };
  link.target = targetId;
  return link;
}
export function restoreLink(project, panelId, index) {
  const link = linkList(project, panelId)[index];
  if (!link) throw new Error('That choice no longer exists.');
  if (!link.repair?.from) throw new Error('This choice was not repaired.');
  link.target = link.repair.from;
  delete link.repair;
  return link;
}
export function repairedLinks(project) {
  return project.panels.flatMap(p => (p.links || []).filter(l => l.repair?.from).map(l => ({ panel: p.id, label: l.label, from: l.repair.from.slice(8), to: l.target })));
}
export function addBehaviorRule(project, panelId, rule = {}) {
  const next = validateBehaviorRules([...(project.behaviorRules || []), { ...rule, panelId }], project.panels);
  project.behaviorRules = next;
  return next[next.length - 1];
}
export function updateBehaviorRule(project, ruleId, patch = {}) {
  const rules = project.behaviorRules || [];
  const index = rules.findIndex(rule => rule.id === ruleId);
  if (index < 0) throw new Error('That behavior rule no longer exists.');
  const merged = { ...rules[index], ...patch, id: rules[index].id, panelId: rules[index].panelId };
  const next = validateBehaviorRules(rules.map((rule, i) => i === index ? merged : rule), project.panels);
  project.behaviorRules = next;
  return next[index];
}
export function removeBehaviorRule(project, ruleId) {
  const rules = project.behaviorRules || [];
  if (!rules.some(rule => rule.id === ruleId)) throw new Error('That behavior rule no longer exists.');
  project.behaviorRules = rules.filter(rule => rule.id !== ruleId);
}
export function isCanonicalDemo(project) {
  try {
    return JSON.stringify(validateProject(project)) === JSON.stringify(validateProject(demo));
  } catch {
    return false;
  }
}
