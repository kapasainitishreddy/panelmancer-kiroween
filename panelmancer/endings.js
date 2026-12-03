/**
 * Ending route comparison over the explicit static graph.
 *
 * Reuses the same authored links/hotspots as auditProject and storyGraph.
 * Paths are deterministic breadth-first shortest paths from the opening
 * passage, with visited-node cycle protection. This is route structure only:
 * editorial conditional rules and imported macros are not executed.
 */
import { panelEdges } from './model.js';

const titleMap = project => new Map(project.panels.map(panel => [panel.id, panel.title]));

/** Valid authored edges in stable order, deduplicated by destination the same
 * way storyGraph collapses parallel links. Broken targets are excluded. */
function validEdges(project, panel) {
  const ids = new Set(project.panels.map(item => item.id));
  const seen = new Set();
  const edges = [];
  for (const { link, linkIndex, kind } of panelEdges(panel)) {
    if (!ids.has(link.target) || seen.has(link.target)) continue;
    seen.add(link.target);
    edges.push({ from: panel.id, to: link.target, label: String(link.label || 'Continue'), kind, linkIndex });
  }
  return edges;
}

function shortestPaths(project) {
  const start = project.panels[0].id;
  const previous = new Map([[start, null]]);
  const previousEdge = new Map();
  const queue = [start];
  for (let index = 0; index < queue.length; index++) {
    const id = queue[index];
    const panel = project.panels.find(item => item.id === id);
    for (const edge of validEdges(project, panel)) {
      if (previous.has(edge.to)) continue;
      previous.set(edge.to, id);
      previousEdge.set(edge.to, edge);
      queue.push(edge.to);
    }
  }
  return { start, previous, previousEdge };
}

function pathTo(paths, titles, target) {
  if (!paths.previous.has(target)) return null;
  const nodes = [];
  const edges = [];
  let current = target;
  for (let guard = 0; guard <= paths.previous.size + 1; guard++) {
    nodes.push(current);
    if (current === paths.start) break;
    const edge = paths.previousEdge.get(current);
    const parent = paths.previous.get(current);
    if (!edge || parent == null) return null;
    edges.push(edge);
    current = parent;
  }
  nodes.reverse();
  edges.reverse();
  const steps = edges.map((edge, index) => ({
    fromId: nodes[index],
    fromTitle: titles.get(nodes[index]) || nodes[index],
    toId: nodes[index + 1],
    toTitle: titles.get(nodes[index + 1]) || nodes[index + 1],
    label: edge.label,
    kind: edge.kind
  }));
  return { nodes, steps };
}

/** Endings use the audit definition: no authored links and no hotspot. */
export function endingRouteData(project) {
  if (!project || !Array.isArray(project.panels) || project.panels.length === 0) {
    return { state: 'empty', endings: [] };
  }
  const paths = shortestPaths(project);
  const endings = project.panels
    .filter(panel => panelEdges(panel).length === 0)
    .map(panel => ({ id: panel.id, title: panel.title, unreachable: !paths.previous.has(panel.id) }));
  return {
    state: endings.length < 2 ? 'insufficient' : 'ready',
    startId: project.panels[0].id,
    startTitle: project.panels[0].title,
    endings
  };
}

export function compareEndingRoutes(project, endingAId, endingBId) {
  const data = endingRouteData(project);
  if (data.state === 'empty') return { ...data, state: 'empty' };
  if (data.state === 'insufficient') return { ...data, state: 'insufficient' };
  if (!endingAId || !endingBId) return { ...data, state: 'select' };
  if (endingAId === endingBId) return { ...data, state: 'same' };
  const aEnding = data.endings.find(ending => ending.id === endingAId);
  const bEnding = data.endings.find(ending => ending.id === endingBId);
  if (!aEnding || !bEnding) return { ...data, state: 'invalid' };
  const titles = titleMap(project);
  const paths = shortestPaths(project);
  const aPath = pathTo(paths, titles, endingAId);
  const bPath = pathTo(paths, titles, endingBId);
  if (!aPath || !bPath) {
    return {
      state: 'unavailable',
      endings: data.endings,
      startId: data.startId,
      startTitle: data.startTitle,
      a: { ...aEnding, path: aPath },
      b: { ...bEnding, path: bPath }
    };
  }
  let sharedCount = 0;
  while (sharedCount < aPath.nodes.length && sharedCount < bPath.nodes.length && aPath.nodes[sharedCount] === bPath.nodes[sharedCount]) sharedCount++;
  const sharedNodes = aPath.nodes.slice(0, sharedCount);
  const lastSharedId = sharedNodes[sharedNodes.length - 1];
  const aStep = aPath.steps[sharedCount - 1] || null;
  const bStep = bPath.steps[sharedCount - 1] || null;
  return {
    state: 'ready',
    endings: data.endings,
    startId: data.startId,
    startTitle: data.startTitle,
    a: { ...aEnding, path: aPath },
    b: { ...bEnding, path: bPath },
    shared: {
      id: lastSharedId,
      title: titles.get(lastSharedId) || lastSharedId,
      nodes: sharedNodes
    },
    split: {
      fromId: lastSharedId,
      fromTitle: titles.get(lastSharedId) || lastSharedId,
      a: aStep,
      b: bStep
    }
  };
}