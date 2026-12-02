// Minimal inert DOM stand-in for Node regression tests that need the real
// Twine 1 importer. It reads tiddler records as text; it never executes the
// imported story, scripts or markup. Browser acceptance uses the real parser.
const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0',
  rsquo: '\u2019', lsquo: '\u2018', rdquo: '\u201d', ldquo: '\u201c',
  mdash: '\u2014', ndash: '\u2013', hellip: '\u2026', copy: '\u00a9',
  reg: '\u00ae', trade: '\u2122'
};

function decodeEntities(value) {
  return String(value).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code) => {
    if (code[0] === '#') {
      const number = code[1]?.toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      try { return Number.isFinite(number) && number >= 0 && number <= 0x10ffff ? String.fromCodePoint(number) : entity; } catch { return entity; }
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? entity;
  });
}

function attribute(attrs, name) {
  const match = new RegExp('\\b' + name + '\\s*=\\s*"([^"]*)"', 'i').exec(attrs);
  return match ? decodeEntities(match[1]) : null;
}

export function twine1FixtureDocument(html) {
  const storeMatch = /<div id="storeArea"[^>]*>([\s\S]*)<\/div>\s*<\/body>/i.exec(html);
  if (!storeMatch) throw new Error('The fixture has no storeArea.');
  const children = [];
  const record = /<div\b([^>]*)>([\s\S]*?)<\/div>/g;
  let match;
  while ((match = record.exec(storeMatch[1]))) {
    const attrs = match[1];
    const tiddler = attribute(attrs, 'tiddler');
    if (tiddler === null) continue;
    const raw = match[2];
    const textContent = decodeEntities(raw);
    children.push({
      hasAttribute: name => name === 'tiddler' || attribute(attrs, name) !== null,
      getAttribute: name => name === 'tiddler' ? tiddler : attribute(attrs, name),
      querySelector: selector => {
        if (selector === 'script') return /<script\b/i.test(raw) ? {} : null;
        if (selector === 'style') return /<style\b/i.test(raw) ? {} : null;
        if (selector.includes('img')) return /<(?:img|audio|video|iframe|object|embed)\b/i.test(raw) ? {} : null;
        return null;
      },
      innerHTML: raw,
      textContent
    });
  }
  return {
    createElement() {
      return {
        set innerHTML(_html) {
          this.content = {
            querySelector: selector => /#storeArea/.test(selector) ? { children } : null
          };
        }
      };
    }
  };
}