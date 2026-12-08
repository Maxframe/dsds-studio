import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApi } from '@server/api';
import { pathKeys } from '@server/projects/paths';
import { Workspace } from '@server/workspace';
import { latest } from './helpers';

let ws: Workspace;
let api: ReturnType<typeof createApi>;
let dir: string;
const send = (body: unknown) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
const write = (path: string, text: string) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
};
const read = (path: string) => readFileSync(join(dir, path), 'utf8');
type Change = { updated: string[]; broken?: Array<{ file: string; href: string }> };
const move = async (from: string, to: string) => {
  const res = await api.request('/api/projects/demo/tree/move', send({ from, to }));
  expect(res.status).toBe(200);
  return (await res.json()) as Change;
};
const remove = async (path: string, route = 'tree') => {
  const res = await api.request(`/api/projects/demo/${route}?path=${encodeURIComponent(path)}`, {
    method: 'DELETE',
  });
  expect(res.status).toBe(200);
  return (await res.json()) as Change;
};
const fileWarnings = async () => {
  const overview = (await (await api.request('/api/projects/demo')).json()) as {
    validation: Record<string, { findings: Array<{ rule: string | null; message: string }> }>;
  };
  return Object.values(overview.validation)
    .flatMap((v) => v.findings)
    .filter((f) => f.rule === 'DSDS-11');
};

const BASE = `$schema: https://designsystemdocspec.org/v0.23.1/dsds.bundled.yaml
schemaVersion: "0.23.1"
name: Demo # keep this comment
entries:
  - kind: system
    id: demo
    name: Demo
    description: See ./tokens/light.tokens.json for colours.
    metadata:
      sourceRoot: ./src
  - kind: theme
    id: light
    name: Light
    description: Light.
    source: tokens/light.tokens.json # bare string
  - kind: component
    id: button
    name: Button
    description: A button.
    sourceFiles:
      - platform: react
        file: "./Button.tsx"
    refs:
      - href: './tokens/light.tokens.json#color'
        rel: source
      - href: https://example.com/tokens/light.tokens.json
        rel: design
    $extensions:
      com.example: { href: ./tokens/light.tokens.json }
refs:
  - href: ./entries/badge.dsds.json
    rel: file
`;
const BADGE = `{
  "kind": "component",
  "id": "badge",
  "name": "Badge",
  "description": "A badge.",
  "refs": [{ "href": "../tokens/light.tokens.json", "rel": "source" }]
}
`;

beforeEach(async () => {
  ws = new Workspace(mkdtempSync(join(tmpdir(), 'dsds-paths-')));
  api = createApi(ws);
  await api.request('/api/projects', send({ name: 'Demo' }));
  dir = join(ws.root, 'demo');
  write('demo.dsds.yaml', BASE);
  write('entries/badge.dsds.json', BADGE);
  write('tokens/light.tokens.json', '{}\n');
  write('src/Button.tsx', 'export {};\n');
});

describe('path fields', () => {
  it('are read from the pack schema', () => {
    const keys = pathKeys(latest?.version ?? '');
    for (const key of ['href', 'source', 'file', 'sourceRoot', 'refs']) expect(keys).toContain(key);
    for (const key of ['id', 'name', 'description', 'to']) expect(keys).not.toContain(key);
  });
});

describe('moving a file that is pointed at', () => {
  it('rewrites only those paths, keeping everything else as written', async () => {
    expect(await fileWarnings()).toEqual([]);
    const { updated } = await move('tokens/light.tokens.json', 'design/light.json');
    expect(updated.sort()).toEqual(['demo.dsds.yaml', 'entries/badge.dsds.json']);
    expect(read('demo.dsds.yaml')).toBe(
      BASE.replace('source: tokens/light.tokens.json', 'source: design/light.json').replace(
        "'./tokens/light.tokens.json#color'",
        "'./design/light.json#color'",
      ),
    );
    expect(read('entries/badge.dsds.json')).toBe(
      BADGE.replace('../tokens/light.tokens.json', '../design/light.json'),
    );
    expect(await fileWarnings()).toEqual([]);
  });

  it('keeps the list of entry files right when one is renamed', async () => {
    await move('entries/badge.dsds.json', 'entries/tag.dsds.json');
    expect(read('demo.dsds.yaml')).toContain('href: ./entries/tag.dsds.json');
  });

  it('reads sourceFiles paths from the sourceRoot', async () => {
    await move('src/Button.tsx', 'src/ui/Button.tsx');
    expect(read('demo.dsds.yaml')).toContain('file: "./ui/Button.tsx"');
  });

  it('follows the sourceRoot folder itself, leaving the paths under it', async () => {
    await move('src', 'code');
    expect(read('demo.dsds.yaml')).toContain('sourceRoot: ./code');
    expect(read('demo.dsds.yaml')).toContain('file: "./Button.tsx"');
  });
});

describe('moving a document', () => {
  it('rewrites its own relative paths', async () => {
    const { updated } = await move('entries/badge.dsds.json', 'docs/components/badge.dsds.json');
    expect(updated.sort()).toEqual(['demo.dsds.yaml', 'docs/components/badge.dsds.json']);
    expect(read('docs/components/badge.dsds.json')).toContain('"../../tokens/light.tokens.json"');
    expect(await fileWarnings()).toEqual([]);
  });

  it('keeps a sourceRoot pointing at the same folder', async () => {
    await move('demo.dsds.yaml', 'docs/demo.dsds.yaml');
    const text = read('docs/demo.dsds.yaml');
    expect(text).toContain('sourceRoot: ../src');
    expect(text).toContain('source: ../tokens/light.tokens.json');
    expect(text).toContain('href: ../entries/badge.dsds.json');
    expect(text).toContain('file: "./Button.tsx"');
  });

  it('changes nothing when both ends move together', async () => {
    write(
      'set/a.dsds.yaml',
      'kind: entry\nid: a\nname: A\ndescription: x\nrefs:\n  - href: ./a.md\n    rel: source\n',
    );
    write('set/a.md', 'a');
    expect((await move('set', 'kept')).updated).toEqual([]);
  });
});

describe('deleting', () => {
  it('drops the document from the list of entry files and names what still points at a file', async () => {
    const change = await remove('entries');
    expect(change.updated).toEqual(['demo.dsds.yaml']);
    expect(read('demo.dsds.yaml')).not.toContain('badge.dsds.json');
    expect(read('demo.dsds.yaml')).not.toContain('\nrefs:');
    expect(read('demo.dsds.yaml')).toContain('# keep this comment');

    const gone = await remove('tokens/light.tokens.json');
    expect(gone.updated).toEqual([]);
    expect(gone.broken).toEqual([
      { file: 'demo.dsds.yaml', href: 'tokens/light.tokens.json' },
      { file: 'demo.dsds.yaml', href: './tokens/light.tokens.json#color' },
    ]);
    expect(existsSync(join(dir, 'tokens/light.tokens.json'))).toBe(false);
  });

  it('does the same when an entry is removed', async () => {
    await remove('entries/badge.dsds.json', 'file');
    expect(read('demo.dsds.yaml')).not.toContain('badge.dsds.json');
  });
});
