import { describe, expect, it } from 'vitest';
import { baseDocument, documentText, oneFilePerEntry, relativeHref } from './documents';
import type { EntrySummary, ProjectOverview } from './types';

const entry = (id: string, kind: string, file: string, origin: EntrySummary['origin']) => ({
  id,
  kind,
  name: id,
  file,
  pointer: origin === 'standalone' ? '' : '/entries/0',
  origin,
});
const overview = (documents: string[], entries: EntrySummary[]): ProjectOverview =>
  ({
    documents: documents.map((path) => ({
      path,
      format: 'yaml',
      base: entries.every((e) => e.file !== path || e.origin !== 'standalone'),
      empty: false,
    })),
    entries,
  }) as unknown as ProjectOverview;

describe('baseDocument', () => {
  it('is not a single-entry file, even one that sorts first', () => {
    const o = overview(
      ['entries/badge.dsds.json', 'json.dsds.json'],
      [
        entry('badge', 'component', 'entries/badge.dsds.json', 'standalone'),
        entry('json', 'system', 'json.dsds.json', 'entries'),
      ],
    );
    expect(baseDocument(o)).toBe('json.dsds.json');
  });

  it('is the list that holds the system entry', () => {
    const o = overview(
      ['a/tokens.dsds.yaml', 'z.dsds.yaml'],
      [
        entry('red', 'token', 'a/tokens.dsds.yaml', 'entries'),
        entry('sys', 'system', 'z.dsds.yaml', 'entries'),
      ],
    );
    expect(baseDocument(o)).toBe('z.dsds.yaml');
  });
});

describe('oneFilePerEntry', () => {
  const o = overview(
    ['base.dsds.yaml', 'entries/a.dsds.json'],
    [
      entry('a', 'component', 'entries/a.dsds.json', 'standalone'),
      entry('t', 'token', 'base.dsds.yaml', 'entries'),
    ],
  );
  it('gives the folder and format a kind uses', () => {
    expect(oneFilePerEntry(o, 'component')).toEqual({
      folder: 'entries/',
      extension: '.dsds.json',
    });
    expect(oneFilePerEntry(o, 'token')).toBeNull();
    expect(oneFilePerEntry(o, 'theme')).toBeNull();
  });
});

describe('relativeHref', () => {
  it('leads from one file to another', () => {
    expect(relativeHref('base.dsds.yaml', 'entries/a.dsds.yaml')).toBe('./entries/a.dsds.yaml');
    expect(relativeHref('docs/base.dsds.yaml', 'docs/a.dsds.yaml')).toBe('./a.dsds.yaml');
    expect(relativeHref('docs/base.dsds.yaml', 'tokens/a.dsds.yaml')).toBe('../tokens/a.dsds.yaml');
  });
});

describe('documentText', () => {
  it('follows the file name', () => {
    expect(documentText('a.dsds.json', { id: 'a' })).toBe('{\n  "id": "a"\n}\n');
    expect(documentText('a.dsds.yaml', { id: 'a' })).toBe('id: a\n');
  });
});
