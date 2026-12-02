/**
 * Portable, integrity-checked restoration archive.
 *
 * The package uses the existing USTAR writer and the BagIt 1.0 layout from
 * RFC 8493 (bagit.txt, bag-info.txt, SHA-256 payload and tag manifests). It
 * also carries a Panelmancer integrity report, an inert original source when
 * the user confirms permission, the offline reader, editable project and
 * Twee source. This is a BagIt-style package, not a claim of BagIt
 * certification or full PREMIS conformance.
 *
 * Import is bounded and atomic: every path, manifest, checksum, required file
 * and the editable project is validated before the caller may replace state.
 */
import { createBagIt, verifyBagIt, parseTar, sha256 } from './bagit.js';
import { auditProject, repairedLinks, validateProject } from './model.js';
import { exportTwee3 } from './twee.js';

export const MAX_ARCHIVE_BYTES = 50 * 1024 * 1024;
export const MAX_ORIGINAL_SOURCE_BYTES = 5 * 1024 * 1024;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const ALLOWED_TAGS = new Set(['bagit.txt', 'bag-info.txt', 'manifest-sha256.txt', 'tagmanifest-sha256.txt']);
const REQUIRED_FILES = [
  'data/panelmancer-project.json',
  'data/panelmancer-offline-reader.html',
  'data/panelmancer-story.twee',
  'data/restoration-report.json',
  'data/source-notes.txt',
  'data/provenance.json',
  'data/credits.txt',
  'data/integrity-report.json'
];

function bytesOf(value) {
  if (typeof value === 'string') return encoder.encode(value);
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  throw new TypeError('Archive content must be text or bytes.');
}

function safeFilename(name) {
  const cleaned = String(name || 'original-source.txt').split(/[\\/]/).pop().replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  return cleaned && cleaned !== '.' && cleaned !== '..' ? cleaned : 'original-source.txt';
}

export function assertSafeArchivePath(path) {
  if (typeof path !== 'string' || !path || path.startsWith('/') || path.includes('\\') || /[\r\n\0%]/.test(path) || path.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new Error('Unsafe archive path: ' + path);
  }
  if (!path.startsWith('data/') && !ALLOWED_TAGS.has(path)) throw new Error('Unexpected archive file: ' + path);
  return path;
}

function parseJson(bytes, label) {
  try {
    return JSON.parse(decoder.decode(bytes));
  } catch {
    throw new Error(label + ' is not valid JSON.');
  }
}

function provenanceFor(project, originalSource, includeOriginal, rightsNote) {
  return {
    '@context': {
      prov: 'http://www.w3.org/ns/prov#',
      schema: 'https://schema.org/',
      premis: 'http://www.loc.gov/premis/rdf/v3/'
    },
    '@graph': [
      {
        '@id': 'urn:panelmancer:source',
        '@type': 'prov:Entity',
        'schema:name': originalSource?.name || 'Original source not attached',
        'premis:formatName': originalSource?.mime || 'unknown',
        'schema:license': rightsNote || 'Rights not independently verified; see source notes.'
      },
      {
        '@id': 'urn:panelmancer:archive',
        '@type': 'prov:Activity',
        'schema:name': 'Portable restoration archive export',
        'prov:endedAtTime': new Date().toISOString(),
        'premis:eventType': 'packaging',
        'premis:eventOutcome': includeOriginal ? 'Inert original source included by user confirmation.' : 'Original source not included.'
      },
      {
        '@id': 'urn:panelmancer:project',
        '@type': 'prov:Entity',
        'schema:name': project.title,
        'prov:wasGeneratedBy': { '@id': 'urn:panelmancer:archive' },
        'prov:wasDerivedFrom': { '@id': 'urn:panelmancer:source' }
      }
    ]
  };
}

/** Build and verify a portable archive. Throws before returning if any
 * required part is missing or the generated package fails verification. */
export async function createPortableArchive({ project, originalSource = null, readerHtml, includeOriginal = false, rightsNote = '', baggingDate } = {}) {
  const safeProject = validateProject(project);
  if (typeof readerHtml !== 'string' || !/^<!doctype html>/i.test(readerHtml) || !readerHtml.includes('id="payload"')) {
    throw new Error('A complete offline reader is required before creating a portable archive.');
  }
  if (encoder.encode(readerHtml).length > MAX_ARCHIVE_BYTES) throw new Error('The offline reader exceeds the archive size limit.');
  const safeRights = String(rightsNote || '').slice(0, 500);
  const sourceName = originalSource ? safeFilename(originalSource.name) : null;
  const sourcePath = sourceName ? 'data/original-source/' + sourceName : null;
  const sourceBytes = originalSource ? bytesOf(originalSource.content) : null;
  if (sourceBytes && sourceBytes.length > MAX_ORIGINAL_SOURCE_BYTES) throw new Error('The original source exceeds the 5 MB archive inclusion limit. Export without it and keep the source separately.');
  const includeSource = Boolean(originalSource && includeOriginal);
  const report = auditProject(safeProject);
  const repairs = repairedLinks(safeProject);
  const payload = [
    { path: 'data/panelmancer-project.json', content: JSON.stringify(safeProject, null, 2) },
    { path: 'data/panelmancer-offline-reader.html', content: readerHtml },
    { path: 'data/panelmancer-story.twee', content: exportTwee3(safeProject).twee },
    { path: 'data/restoration-report.json', content: JSON.stringify({ schema: 'panelmancer-restoration-report-v1', title: safeProject.title, provenance: safeProject.provenance, sourceNotes: safeProject.sourceNotes || '', compatibility: safeProject.compatibility || null, warnings: safeProject.warnings || [], routes: report, repairs }, null, 2) },
    { path: 'data/source-notes.txt', content: safeProject.sourceNotes || 'No source notes were recorded.' },
    { path: 'data/provenance.json', content: JSON.stringify(provenanceFor(safeProject, includeSource ? originalSource : null, includeSource, safeRights), null, 2) },
    { path: 'data/credits.txt', content: [
      'Panelmancer portable restoration archive',
      '',
      'Project provenance: ' + safeProject.provenance,
      'Source SHA-256 (imported text, UTF-8): ' + (safeProject.compatibility?.sourceSha256 || 'not recorded'),
      '',
      'Source notes and credits:',
      safeProject.sourceNotes || 'No source notes were recorded.',
      '',
      'Original source: ' + (includeSource ? sourceName + ' (inert bytes; never executed by this archive)' : 'not included'),
      'Rights: ' + (safeRights || 'Self-reported only; no copyright clearance or license verification is claimed.'),
      'Editorial behavior rules: ' + (safeProject.behaviorRules?.length || 0) + ' (authored in Panelmancer, not recovered source behavior)',
      '',
      'Integrity: SHA-256 checksums detect changes only when compared with a trusted manifest. This archive is not digitally signed.'
    ].join('\n') }
  ];
  if (includeSource) {
    payload.push({ path: sourcePath, content: sourceBytes });
    payload.push({ path: 'data/original-source-record.json', content: JSON.stringify({ name: originalSource.name, mime: originalSource.mime || 'text/plain', included: true, path: sourcePath, bytes: sourceBytes.length, rights: safeRights || 'User confirmed permission to include the inert original source.' }, null, 2) });
  } else {
    payload.push({ path: 'data/original-source-not-attached.txt', content: 'The original source file was not included. This can mean it was not attached to the session or the user did not confirm permission. Keep the original separately and compare it with the restored project; this archive does not pretend the restored copy is the original.' });
  }
  const integrityFiles = [];
  for (const file of payload) {
    const bytes = bytesOf(file.content);
    integrityFiles.push({ path: file.path, bytes: bytes.length, sha256: await sha256(bytes) });
  }
  const integrity = {
    schema: 'panelmancer-integrity-v1',
    algorithm: 'SHA-256',
    createdAt: new Date().toISOString(),
    files: integrityFiles,
    note: 'Checksums detect changes only when compared with a trusted manifest. This archive is not digitally signed and does not authenticate its creator.'
  };
  payload.push({ path: 'data/integrity-report.json', content: JSON.stringify(integrity, null, 2) });
  const totalBytes = payload.reduce((sum, file) => sum + bytesOf(file.content).length, 0);
  if (totalBytes > MAX_ARCHIVE_BYTES) throw new Error('The portable archive exceeds the 50 MB limit. Export without the original source or reduce embedded artwork.');
  const safeName = (safeProject.title || 'story').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'story';
  const bag = await createBagIt({ payload, baggingDate, identifier: 'panelmancer-portable-' + safeName });
  if (bag.archive.length > MAX_ARCHIVE_BYTES) throw new Error('The portable archive exceeds the 50 MB limit including tar overhead. Export without the original source or reduce embedded artwork.');
  const verified = await verifyBagIt(bag.files);
  if (!verified.valid) throw new Error('The generated archive failed verification: ' + verified.errors.join('; '));
  return { archive: bag.archive, payloadFiles: bag.payloadFiles, payloadBytes: bag.payloadBytes, integrity, includeOriginal: includeSource };
}

/** Read and fully validate a portable archive. Never mutates app state. */
export async function readPortableArchive(archive, { maxBytes = MAX_ARCHIVE_BYTES } = {}) {
  const bytes = archive instanceof Uint8Array ? archive : new Uint8Array(archive);
  if (bytes.length > maxBytes) throw new Error(`Archive is ${bytes.length} bytes; the import limit is ${maxBytes} bytes. Nothing was imported.`);
  let files;
  try {
    files = parseTar(bytes);
  } catch (error) {
    throw new Error('Archive is not a readable USTAR package: ' + error.message);
  }
  const seen = new Set();
  for (const file of files) {
    assertSafeArchivePath(file.path);
    if (seen.has(file.path)) throw new Error('Duplicate archive path: ' + file.path);
    seen.add(file.path);
  }
  const verification = await verifyBagIt(files);
  if (!verification.valid) throw new Error('Archive verification failed: ' + verification.errors.join('; '));
  const byPath = new Map(files.map(file => [file.path, file.bytes]));
  for (const path of REQUIRED_FILES) if (!byPath.has(path)) throw new Error('Archive is missing required file ' + path + '.');
  const project = validateProject(parseJson(byPath.get('data/panelmancer-project.json'), 'Editable project'));
  const readerHtml = decoder.decode(byPath.get('data/panelmancer-offline-reader.html'));
  if (!/^<!doctype html>/i.test(readerHtml) || !readerHtml.includes('id="payload"')) throw new Error('The archived offline reader is incomplete.');
  const integrity = parseJson(byPath.get('data/integrity-report.json'), 'Integrity report');
  if (integrity?.schema !== 'panelmancer-integrity-v1' || integrity.algorithm !== 'SHA-256' || !Array.isArray(integrity.files)) {
    throw new Error('Integrity report is missing or unsupported.');
  }
  const payloadPaths = [...byPath.keys()].filter(path => path.startsWith('data/') && path !== 'data/integrity-report.json').sort();
  const reportPaths = integrity.files.map(entry => String(entry.path || '')).sort();
  if (JSON.stringify(payloadPaths) !== JSON.stringify(reportPaths)) throw new Error('Integrity report file list does not match the archive payload.');
  for (const entry of integrity.files) {
    assertSafeArchivePath(entry.path);
    const payload = byPath.get(entry.path);
    if (!payload) throw new Error('Integrity report references missing file ' + entry.path + '.');
    if (payload.length !== Number(entry.bytes)) throw new Error('Integrity report size mismatch for ' + entry.path + '.');
    if (await sha256(payload) !== entry.sha256) throw new Error('Integrity checksum mismatch for ' + entry.path + '.');
  }
  let originalSource = null;
  if (byPath.has('data/original-source-record.json')) {
    const record = parseJson(byPath.get('data/original-source-record.json'), 'Original source record');
    const path = String(record.path || '');
    if (record.included !== true || !path.startsWith('data/original-source/') || !byPath.has(path)) throw new Error('Original source record is incomplete.');
    const sourceBytes = byPath.get(path);
    if (sourceBytes.length > MAX_ORIGINAL_SOURCE_BYTES) throw new Error('The archived original source exceeds the 5 MB import limit.');
    originalSource = {
      name: String(record.name || 'original-source.txt').slice(0, 200),
      mime: String(record.mime || 'text/plain').slice(0, 100),
      content: decoder.decode(sourceBytes)
    };
  }
  return { project, originalSource, readerHtml, integrity, payloadFiles: payloadPaths.length, archiveBytes: bytes.length };
}