import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { isPair, isScalar, parseDocument, visit, type Scalar } from 'yaml';
import { DOCUMENT_FILE } from '@shared/documents';
import { buildPointer } from '@shared/pointer';
import type { PathChanges } from '@shared/types';
import { DsdsDocument } from '../documents/document';
import { listPacks, PACKS_DIR } from '../packs';
import { Project } from './project';

/**
 * Keeps the relative paths in documents right when a file is moved or deleted. Only a path that led
 * to something before is touched, and only its own characters are replaced, so a document keeps its
 * comments, quoting and layout.
 */

type BrokenPath = NonNullable<PathChanges['broken']>[number];

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** How the schema says "this is a path or URL". */
const PATH_REF = /(ref\.schema\.yaml(#\/\$defs\/list)?|\/\$defs\/(href|targets?))$/;

const marksPath = (node: unknown): boolean => {
  if (!isRecord(node)) return false;
  if (node.format === 'uri-reference') return true;
  if (typeof node.$ref === 'string' && PATH_REF.test(node.$ref)) return true;
  const parts = [node.items, node.oneOf, node.anyOf, node.allOf].flat();
  return parts.some(marksPath);
};

const keyCache = new Map<string, ReadonlySet<string>>();

/** The names of the fields that hold paths, read from a pack's schema. */
export function pathKeys(packVersion: string): ReadonlySet<string> {
  const cached = keyCache.get(packVersion);
  if (cached) return cached;
  const keys = new Set<string>();
  (function walk(node: unknown) {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!isRecord(node)) return;
    if (isRecord(node.properties)) {
      for (const [name, schema] of Object.entries(node.properties))
        if (marksPath(schema)) keys.add(name);
    }
    Object.values(node).forEach(walk);
  })(
    JSON.parse(
      readFileSync(join(PACKS_DIR, packVersion, 'schema/dsds.bundled.schema.json'), 'utf8'),
    ),
  );
  keyCache.set(packVersion, keys);
  return keys;
}

const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/** `./tokens.json#color` is the file `./tokens.json` and the rest `#color`. */
function split(href: string): [string, string] {
  const at = href.search(/[#?]/);
  return at < 0 ? [href, ''] : [href.slice(0, at), href.slice(at)];
}

interface PathValue {
  scalar: Scalar;
  value: string;
  /** Under `sourceFiles`, whose paths start from the system's `sourceRoot` (DSDS-11). */
  source: boolean;
}

/** Every relative path written in a document. `$extensions` belongs to someone else. */
function pathsIn(text: string, keys: ReadonlySet<string>): PathValue[] {
  const doc = parseDocument(text);
  if (doc.errors.length) return [];
  const out: PathValue[] = [];
  visit(doc, {
    Scalar(position, scalar, ancestors) {
      if (position === 'key' || typeof scalar.value !== 'string') return;
      const names = ancestors.flatMap((a) =>
        isPair(a) && isScalar(a.key) ? [String(a.key.value)] : [],
      );
      const key = names.at(-1);
      if (!key || !keys.has(key) || names.includes('$extensions')) return;
      const [file] = split(scalar.value);
      if (!file || /\s/.test(file) || URL_SCHEME.test(file) || file.startsWith('/')) return;
      out.push({ scalar, value: scalar.value, source: names.includes('sourceFiles') });
    },
  });
  return out;
}

interface Document {
  path: string;
  abs: string;
  text: string;
}

function read(dir: string) {
  const project = Project.load({ dir });
  const pack = project.pack()?.pack.version ?? listPacks()[0]?.version;
  const documents: Document[] = project.documents.map((d) => ({
    path: d.path,
    abs: d.absPath,
    text: readFileSync(d.absPath, 'utf8'),
  }));
  // Where `sourceFiles` paths start: the folder the first system entry names, if it names one.
  let sourceRoot: string | null = null;
  for (const d of project.documents) {
    const value = d.doc.toValue();
    if (!isRecord(value)) continue;
    const entries = value.kind ? [value] : Array.isArray(value.entries) ? value.entries : [];
    for (const e of entries as unknown[]) {
      if (!isRecord(e) || e.kind !== 'system' || !isRecord(e.metadata)) continue;
      const root = e.metadata.sourceRoot;
      if (sourceRoot === null && typeof root === 'string' && !URL_SCHEME.test(root))
        sourceRoot = resolve(dirname(d.absPath), root);
    }
  }
  return { documents, sourceRoot, keys: pack ? pathKeys(pack) : new Set<string>() };
}

const under = (abs: string, from: string) => abs === from || abs.startsWith(`${from}${sep}`);

/** The same value written in the same style of quoting. */
function written(scalar: Scalar, value: string): string {
  if (scalar.type === 'QUOTE_SINGLE') return `'${value.replace(/'/g, "''")}'`;
  const plain = scalar.type === 'PLAIN' && /^[\w./~@#?=&%+-]+$/.test(value);
  return plain ? value : JSON.stringify(value);
}

/** The relative path to `target`, in the manner of the one it replaces. */
function relativeLike(old: string, base: string, target: string): string {
  let next = relative(base, target).split(sep).join('/') || '.';
  if (old.startsWith('./') && !next.startsWith('..') && next !== '.') next = `./${next}`;
  return old.endsWith('/') ? `${next}/` : next;
}

/**
 * Work out the new text of every document before `from` moves to `to`. Call the result after the
 * move: it writes the documents where they are then, and returns their paths.
 */
export function planMove(dir: string, from: string, to: string): () => string[] {
  const root = resolve(dir);
  const source = resolve(root, from);
  const target = resolve(root, to);
  const moved = (abs: string) =>
    under(abs, source) ? `${target}${abs.slice(source.length)}` : abs;
  const { documents, sourceRoot, keys } = read(root);

  const rewritten: Array<{ abs: string; path: string; text: string }> = [];
  for (const d of documents) {
    const newAbs = moved(d.abs);
    // A document renamed to something else is no longer one, and is left as it is.
    if (!DOCUMENT_FILE.test(newAbs)) continue;
    const edits: Array<{ start: number; end: number; text: string }> = [];
    for (const p of pathsIn(d.text, keys)) {
      const [file, rest] = split(p.value);
      const fromRoot = p.source && sourceRoot !== null;
      const oldBase = fromRoot ? sourceRoot : dirname(d.abs);
      const newBase = fromRoot ? moved(sourceRoot) : dirname(newAbs);
      const was = resolve(oldBase, file);
      if (!existsSync(was) || resolve(newBase, file) === moved(was)) continue;
      const range = p.scalar.range;
      if (!range || p.scalar.type?.startsWith('BLOCK')) continue;
      const next = `${relativeLike(file, newBase, moved(was))}${rest}`;
      edits.push({ start: range[0], end: range[1], text: written(p.scalar, next) });
    }
    if (edits.length === 0) continue;
    let text = d.text;
    for (const e of edits.sort((a, b) => b.start - a.start))
      text = `${text.slice(0, e.start)}${e.text}${text.slice(e.end)}`;
    rewritten.push({ abs: newAbs, path: relative(root, newAbs).split(sep).join('/'), text });
  }
  return () =>
    rewritten.map((r) => {
      writeFileSync(r.abs, r.text);
      return r.path;
    });
}

/** The pointers of the `rel: file` refs in a value that lead to something being deleted. */
function listingsOf(value: unknown, leads: (href: string) => boolean): string[] {
  const out: string[] = [];
  (function walk(node: unknown, at: Array<string | number>) {
    if (Array.isArray(node)) return node.forEach((v, i) => walk(v, [...at, i]));
    if (!isRecord(node)) return;
    if (node.rel === 'file' && typeof node.href === 'string' && leads(node.href))
      out.push(buildPointer(at));
    for (const [key, v] of Object.entries(node)) if (key !== '$extensions') walk(v, [...at, key]);
  })(value, []);
  return out;
}

/**
 * Work out what deleting `path` does to the other documents. A `rel: file` ref only says "read this
 * document too", so it is removed with the document. Any other path says something about the entry
 * that holds it, so it is kept and reported. Call the result after the deletion.
 */
export function planDelete(
  dir: string,
  path: string,
): () => { updated: string[]; broken: BrokenPath[] } {
  const root = resolve(dir);
  const gone = resolve(root, path);
  const { documents, sourceRoot, keys } = read(root);

  const rewritten: Array<{ abs: string; path: string; text: string }> = [];
  const broken: BrokenPath[] = [];
  for (const d of documents) {
    if (under(d.abs, gone)) continue;
    const leads = (href: string, base = dirname(d.abs)) => {
      const [file] = split(href);
      if (!file || URL_SCHEME.test(file)) return false;
      const was = resolve(base, file);
      return under(was, gone) && existsSync(was);
    };
    const doc = DsdsDocument.parse(d.text);
    if (doc.parseErrors.length) continue;
    const listings = listingsOf(doc.toValue(), (href) => leads(href));
    // Last first, so the pointers of the ones before stay right. An emptied list goes too.
    for (const pointer of [...listings].reverse()) {
      doc.removeAt(pointer);
      const list = pointer.slice(0, pointer.lastIndexOf('/'));
      const left = doc.getAt(list);
      if (Array.isArray(left) && left.length === 0) doc.removeAt(list);
    }
    const text = doc.toText();
    if (listings.length) rewritten.push({ abs: d.abs, path: d.path, text });
    for (const p of pathsIn(text, keys)) {
      const base = p.source && sourceRoot !== null ? sourceRoot : dirname(d.abs);
      if (leads(p.value, base)) broken.push({ file: d.path, href: p.value });
    }
  }
  return () => ({
    updated: rewritten.map((r) => {
      writeFileSync(r.abs, r.text);
      return r.path;
    }),
    broken,
  });
}
