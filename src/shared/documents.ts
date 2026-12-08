import { stringify } from 'yaml';
import type { ProjectOverview } from './types';

/** Which documents a project has, and what a new one looks like. */
export const DOCUMENT_FILE = /\.dsds\.(ya?ml|json)$/;

/**
 * The project's base document: the list of entries that holds the system entry, else the first list
 * of entries. A file with a single entry is never it.
 */
export function baseDocument(overview: ProjectOverview): string | undefined {
  const lists = overview.documents.filter((d) => d.base).map((d) => d.path);
  const system = overview.entries.find((e) => e.kind === 'system' && lists.includes(e.file));
  return system?.file ?? lists[0];
}

export const folderOf = (path: string): string => path.slice(0, path.lastIndexOf('/') + 1);

/**
 * Where entries of this kind are kept one per file: the folder and extension of such a file, if most
 * of them are kept that way. Null when they live in lists.
 */
export function oneFilePerEntry(
  overview: ProjectOverview,
  kind: string,
): { folder: string; extension: string } | null {
  const same = overview.entries.filter((e) => e.origin !== 'shared' && e.kind === kind);
  const alone = same.filter((e) => e.origin === 'standalone');
  const first = alone[0];
  if (!first || alone.length * 2 <= same.length) return null;
  return {
    folder: folderOf(first.file),
    extension: DOCUMENT_FILE.exec(first.file)?.[0] ?? '.dsds.yaml',
  };
}

/** The `href` that leads from one project file to another. */
export function relativeHref(from: string, to: string): string {
  const base = folderOf(from).split('/').filter(Boolean);
  const target = to.split('/');
  while (base.length && target.length > 1 && base[0] === target[0]) {
    base.shift();
    target.shift();
  }
  return `${base.length ? '../'.repeat(base.length) : './'}${target.join('/')}`;
}

/** The text of a new document, in the format its file name asks for. */
export function documentText(path: string, value: unknown): string {
  return path.endsWith('.json')
    ? `${JSON.stringify(value, null, 2)}\n`
    : stringify(value, { lineWidth: 0 });
}
