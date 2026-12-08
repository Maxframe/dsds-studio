import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApi } from '@server/api';
import { Workspace } from '@server/workspace';
import type { FileNode } from '@shared/types';

let ws: Workspace;
let api: ReturnType<typeof createApi>;
let dir: string;
const send = (method: string, body: unknown) => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
const url = (rest: string) => `/api/projects/demo${rest}`;
const create = (type: 'file' | 'folder', path: string, text?: string) =>
  api.request(url('/tree'), send('POST', { type, path, text }));
const move = (from: string, to: string) =>
  api.request(url('/tree/move'), send('POST', { from, to }));
const remove = (path: string) =>
  api.request(url(`/tree?path=${encodeURIComponent(path)}`), { method: 'DELETE' });
const tree = async () => (await (await api.request(url('/tree'))).json()) as FileNode[];
const paths = (nodes: FileNode[]): string[] =>
  nodes.flatMap((n) => [`${n.path}${n.type === 'folder' ? '/' : ''}`, ...paths(n.children ?? [])]);

beforeEach(async () => {
  ws = new Workspace(mkdtempSync(join(tmpdir(), 'dsds-files-')));
  api = createApi(ws);
  await api.request('/api/projects', send('POST', { name: 'Demo' }));
  dir = join(ws.root, 'demo');
});

describe('file tree', () => {
  it('lists folders first, then files, and leaves out the folders the app owns', async () => {
    mkdirSync(join(dir, 'docs'));
    mkdirSync(join(dir, '.git'));
    mkdirSync(join(dir, '.dsds-trash'));
    writeFileSync(join(dir, 'docs', 'notes.md'), 'hi');
    expect(paths(await tree())).toEqual(['docs/', 'docs/notes.md', 'demo.dsds.yaml']);
  });

  it('shows a symbolic link but never follows or writes through it', async () => {
    const outside = mkdtempSync(join(tmpdir(), 'dsds-outside-'));
    writeFileSync(join(outside, 'a.json'), '{}');
    symlinkSync(outside, join(dir, 'tokens'), 'dir');
    expect((await tree()).find((n) => n.name === 'tokens')).toMatchObject({ type: 'link' });
    expect(paths(await tree())).not.toContain('tokens/a.json');
    expect((await create('file', 'tokens/new.md', '')).status).toBe(400);
    expect((await remove('tokens/a.json')).status).toBe(400);
    expect((await api.request(url('/text?path=tokens/a.json'))).status).toBe(400);
    expect(existsSync(join(outside, 'new.md'))).toBe(false);
  });

  it('creates folders and files, and never overwrites', async () => {
    expect((await create('folder', 'docs/guides')).status).toBe(201);
    expect((await create('file', 'docs/guides/intro.md', '# Intro\n')).status).toBe(201);
    expect(readFileSync(join(dir, 'docs/guides/intro.md'), 'utf8')).toBe('# Intro\n');
    expect((await create('file', 'docs/guides/intro.md', 'x')).status).toBe(409);
    expect((await create('folder', 'docs')).status).toBe(409);
    expect(readFileSync(join(dir, 'docs/guides/intro.md'), 'utf8')).toBe('# Intro\n');
  });

  it('rejects paths that leave the project or touch its own folders', async () => {
    for (const path of ['../x', '/etc/x', 'a/../../x', '.git/config', '.dsds-trash/x', '']) {
      expect((await create('file', path, '')).status, path).toBe(400);
    }
  });

  it('renames and moves files and folders without overwriting', async () => {
    await create('file', 'a.md', 'a');
    await create('file', 'b.md', 'b');
    expect((await move('a.md', 'b.md')).status).toBe(409);
    expect((await move('a.md', 'docs/c.md')).status).toBe(200);
    expect((await move('docs', 'documentation')).status).toBe(200);
    expect(readFileSync(join(dir, 'documentation/c.md'), 'utf8')).toBe('a');
    expect((await move('documentation', 'documentation/inner')).status).toBe(400);
    expect((await move('nope.md', 'x.md')).status).toBe(404);
  });

  it('moves what is deleted to the trash', async () => {
    await create('file', 'docs/a.md', 'a');
    const res = await remove('docs');
    expect(res.status).toBe(200);
    const { trashed } = (await res.json()) as { trashed: string };
    expect(readFileSync(join(dir, trashed, 'a.md'), 'utf8')).toBe('a');
    expect(existsSync(join(dir, 'docs'))).toBe(false);
  });

  it('keeps at least one DSDS document', async () => {
    expect((await remove('demo.dsds.yaml')).status).toBe(400);
    expect((await move('demo.dsds.yaml', 'demo.txt')).status).toBe(400);
    expect(existsSync(join(dir, 'demo.dsds.yaml'))).toBe(true);
  });
});

describe('the schema version', () => {
  it('stays declared by some document', async () => {
    await create('file', 'one.dsds.yaml', 'kind: entry\nid: one\nname: One\ndescription: x\n');
    const res = await remove('demo.dsds.yaml');
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain('schema version');
    expect((await move('demo.dsds.yaml', 'docs/demo.dsds.yaml')).status).toBe(200);
  });
});

describe('text files', () => {
  it('reads and writes any text file, and refuses to overwrite a change made on disk', async () => {
    await create('file', 'notes.md', 'one');
    expect(await (await api.request(url('/text?path=notes.md'))).json()).toEqual({ text: 'one' });
    const put = (text: string) => api.request(url('/text?path=notes.md'), send('PUT', { text }));
    expect((await put('two: [unclosed')).status).toBe(200);
    writeFileSync(join(dir, 'notes.md'), 'changed elsewhere');
    expect((await put('three')).status).toBe(409);
    expect(readFileSync(join(dir, 'notes.md'), 'utf8')).toBe('changed elsewhere');
  });

  it('refuses a binary file', async () => {
    writeFileSync(join(dir, 'logo.png'), Buffer.from([137, 80, 0, 1]));
    expect((await api.request(url('/text?path=logo.png'))).status).toBe(400);
  });

  it('says which documents are lists of entries and which are still empty', async () => {
    await create('file', 'blank.dsds.yaml', '');
    const overview = await (await api.request(url(''))).json();
    expect(overview.documents).toEqual([
      { path: 'blank.dsds.yaml', format: 'yaml', base: false, empty: true },
      { path: 'demo.dsds.yaml', format: 'yaml', base: true, empty: false },
    ]);
  });
});
