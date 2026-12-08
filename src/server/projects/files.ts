import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { DOCUMENT_FILE } from '@shared/documents';
import type { FileNode } from '@shared/types';
import { DsdsDocument } from '../documents/document';
import { TRASH_DIR } from './project';

/**
 * The files and folders of a documentation folder, as the Files view shows and changes them.
 * Symbolic links are listed but never followed: a linked token folder belongs to someone else.
 * Nothing is overwritten, and deleting means moving to `.dsds-trash/`.
 */
const HIDDEN = new Set(['.git', 'node_modules', TRASH_DIR]);
/** Larger files are not text anyone edits here. */
const MAX_TEXT_BYTES = 2 * 1024 * 1024;

export class FileError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 = 400,
  ) {
    super(message);
  }
}

/** Anything at the path, including a broken symbolic link. */
function statOf(path: string) {
  try {
    return lstatSync(path);
  } catch {
    return null;
  }
}

/**
 * The absolute path of a project-relative one. Refuses absolute paths, `..`, the folders the app
 * owns, and any path that goes through a symbolic link.
 */
export function pathInside(dir: string, path: string): string {
  const parts = path.split('/');
  const bad = parts.some((p) => p === '' || p === '.' || p === '..' || HIDDEN.has(p));
  if (bad || path.includes('\\') || path.includes('\0'))
    throw new FileError(`"${path}" is not a valid path in this project`);
  let at = dir;
  for (const part of parts) {
    at = join(at, part);
    if (statOf(at)?.isSymbolicLink())
      throw new FileError('That path is a link to somewhere else and cannot be changed here');
  }
  return at;
}

/** Folders first, then files, each by name. */
export function listTree(dir: string, rel = ''): FileNode[] {
  const nodes: FileNode[] = [];
  for (const name of readdirSync(join(dir, rel))) {
    if (HIDDEN.has(name)) continue;
    const path = rel ? `${rel}/${name}` : name;
    const stat = lstatSync(join(dir, path));
    if (stat.isSymbolicLink()) nodes.push({ name, path, type: 'link' });
    else if (stat.isDirectory())
      nodes.push({ name, path, type: 'folder', children: listTree(dir, path) });
    else if (stat.isFile()) nodes.push({ name, path, type: 'file' });
  }
  const rank = (n: FileNode) => (n.type === 'folder' ? 0 : 1);
  return nodes.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

/** Make the folders above a path. A file in the way is reported, not replaced. */
function makeParents(abs: string): void {
  try {
    mkdirSync(dirname(abs), { recursive: true });
  } catch {
    throw new FileError('A file is in the way of that folder', 409);
  }
}

export function createFolder(dir: string, path: string): void {
  const abs = pathInside(dir, path);
  if (statOf(abs)) throw new FileError(`"${path}" already exists`, 409);
  makeParents(abs);
  mkdirSync(abs);
}

export function createFile(dir: string, path: string, text: string): void {
  const abs = pathInside(dir, path);
  if (statOf(abs)) throw new FileError(`"${path}" already exists`, 409);
  makeParents(abs);
  writeFileSync(abs, text, { flag: 'wx' });
}

const filesIn = (nodes: FileNode[]): string[] =>
  nodes.flatMap((n) => (n.type === 'file' ? [n.path] : filesIn(n.children ?? [])));

const declaresVersion = (abs: string): boolean =>
  DsdsDocument.parse(readFileSync(abs, 'utf8')).isBaseDocument;

/**
 * A project needs a document, and the schema version one of them declares: without it nothing says
 * which schema pack to use. So neither the last document nor the last that declares it may go.
 */
function keepProjectReadable(dir: string, leaving: string, arrivingAs: string | null): void {
  const documents = filesIn(listTree(dir)).filter((p) => DOCUMENT_FILE.test(p));
  const staying = documents.filter((p) => {
    if (p !== leaving && !p.startsWith(`${leaving}/`)) return true;
    return arrivingAs !== null && DOCUMENT_FILE.test(`${arrivingAs}${p.slice(leaving.length)}`);
  });
  if (documents.length > 0 && staying.length === 0)
    throw new FileError('A project needs at least one DSDS document (.dsds.yaml or .dsds.json)');
  const declaring = documents.filter((p) => declaresVersion(join(dir, p)));
  if (declaring.length > 0 && !declaring.some((p) => staying.includes(p)))
    throw new FileError(
      `${declaring[0]} is the only document that declares the schema version, so it has to stay`,
    );
}

/** Rename or move a file or folder. */
export function movePath(dir: string, from: string, to: string): void {
  const source = pathInside(dir, from);
  const target = pathInside(dir, to);
  if (!statOf(source)) throw new FileError(`"${from}" does not exist`, 404);
  if (to === from) return;
  if (to.startsWith(`${from}/`)) throw new FileError('A folder cannot be moved into itself');
  if (statOf(target)) throw new FileError(`"${to}" already exists`, 409);
  keepProjectReadable(dir, from, to);
  makeParents(target);
  renameSync(source, target);
}

/** Move a file or folder to the trash. Returns where it went, relative to the project. */
export function trashPath(dir: string, path: string): string {
  const abs = pathInside(dir, path);
  if (!statOf(abs)) throw new FileError(`"${path}" does not exist`, 404);
  keepProjectReadable(dir, path, null);
  mkdirSync(join(dir, TRASH_DIR), { recursive: true });
  const name = `${Date.now()}-${path.replace(/\//g, '__')}`;
  renameSync(abs, join(dir, TRASH_DIR, name));
  return `${TRASH_DIR}/${name}`;
}

export function readText(dir: string, path: string): string {
  const abs = pathInside(dir, path);
  if (!existsSync(abs) || !lstatSync(abs).isFile())
    throw new FileError(`"${path}" does not exist`, 404);
  if (lstatSync(abs).size > MAX_TEXT_BYTES) throw new FileError('The file is too large to edit');
  const data = readFileSync(abs);
  if (data.includes(0)) throw new FileError('This is not a text file, so it cannot be edited here');
  return data.toString('utf8');
}
