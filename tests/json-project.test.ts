import { cpSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Project } from '@server/projects/project';
import { validateDocument } from '@server/validator/adapter';
import { latest } from './helpers';

const version = latest?.version ?? '';
const source = join(__dirname, 'fixtures', 'json-project');

describe('a project written entirely in JSON', () => {
  const load = (dir = source) => Project.load({ dir, rootFile: 'json-design.dsds.json' });

  it('follows rel: file refs between JSON documents', () => {
    const project = load();
    expect(project.problems).toEqual([]);
    expect(project.documents.map((d) => [d.path, d.format]).sort()).toEqual([
      ['entries/badge.dsds.json', 'json'],
      ['json-design.dsds.json', 'json'],
    ]);
    expect(project.entries().map((e) => e.id)).toContain('badge');
  });

  it('validates cleanly and resolves across files', () => {
    const project = load();
    for (const d of project.documents) {
      expect(validateDocument(d.doc, version, {}).errors).toBe(0);
    }
    expect(project.resolve(version).problems).toEqual([]);
  });

  it('keeps JSON on edit and leaves untouched files byte for byte', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dsds-json-'));
    cpSync(source, dir, { recursive: true });
    const project = load(dir);
    const badge = project.documents.find((d) => d.path === 'entries/badge.dsds.json');
    badge?.doc.setAt('/description', 'A tiny label.');
    const text = badge?.doc.toText() ?? '';
    expect(JSON.parse(text).description).toBe('A tiny label.');
    expect(text.trimStart().startsWith('{')).toBe(true);
    const base = project.documents.find((d) => d.path === 'json-design.dsds.json');
    expect(base?.doc.toText()).toBe(readFileSync(join(source, 'json-design.dsds.json'), 'utf8'));
  });
});
