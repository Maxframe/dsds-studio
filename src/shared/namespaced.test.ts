import { describe, expect, it } from 'vitest';
import {
  inferNamespace,
  kindLabels,
  normalizeCustom,
  parseNamespace,
  projectNamespace,
} from './namespaced';

// The pack's `common/id` namespaced pattern: lowercase words, at least one dot.
const PATTERN = '^[a-z0-9]+(-[a-z0-9]+)*(\\.[a-z0-9]+(-[a-z0-9]+)*)+$';

describe('kindLabels', () => {
  it('leaves a well-known value as it is, and shows a custom one without its namespace', () => {
    const labels = kindLabels(['component', 'acme.test', 'acme.my-widget']);
    expect(labels.get('component')).toBe('component');
    expect(labels.get('acme.test')).toBe('Test');
    expect(labels.get('acme.my-widget')).toBe('My widget');
  });

  it('uses the last part of a deeper namespace', () => {
    expect(kindLabels(['acme.ui.chart']).get('acme.ui.chart')).toBe('Chart');
  });

  it('keeps the full value only where two custom kinds would look the same', () => {
    const labels = kindLabels(['acme.test', 'other.test', 'acme.card']);
    expect(labels.get('acme.test')).toBe('acme.test');
    expect(labels.get('other.test')).toBe('other.test');
    expect(labels.get('acme.card')).toBe('Card');
  });
});

describe('normalizeCustom: what a person types becomes a valid namespaced value', () => {
  it('adds the project namespace to a plain name', () => {
    expect(normalizeCustom('Reports', 'acme', PATTERN)).toBe('acme.reports');
    expect(normalizeCustom('  Release notes ', 'acme', PATTERN)).toBe('acme.release-notes');
    expect(normalizeCustom('Q&A / FAQ', 'acme', PATTERN)).toBe('acme.q-a-faq');
  });

  it('keeps a value that already is namespaced and valid', () => {
    expect(normalizeCustom('other.widget', 'acme', PATTERN)).toBe('other.widget');
  });

  it('refuses text with nothing usable in it', () => {
    expect(normalizeCustom('  ', 'acme', PATTERN)).toBeNull();
    expect(normalizeCustom('!!!', 'acme', PATTERN)).toBeNull();
  });

  it('never produces a value the schema would reject', () => {
    expect(normalizeCustom('x', 'Not Valid!', PATTERN)).toBeNull();
  });
});

describe('inferNamespace', () => {
  it('is the namespace most values use, and null when none is namespaced', () => {
    expect(inferNamespace(['system', 'acme.a', 'acme.b', 'other.c'])).toBe('acme');
    expect(inferNamespace(['acme.ui.a', 'acme.ui.b', 'acme.c'])).toBe('acme.ui');
    expect(inferNamespace(['system', 'component'])).toBeNull();
  });
});

describe('projectNamespace', () => {
  it('reuses the namespace the project already uses most', () => {
    expect(projectNamespace(['system', 'acme.a', 'acme.b', 'other.c'], 'demo')).toBe('acme');
  });

  it("otherwise is the project's own id, made valid as a namespace", () => {
    expect(projectNamespace(['system', 'component'], 'demo')).toBe('demo');
    expect(projectNamespace([], 'My Design System')).toBe('my-design-system');
  });

  it('falls back to a plain word when nothing usable is left', () => {
    expect(projectNamespace([], '???')).toBe('custom');
    expect(projectNamespace([])).toBe('custom');
  });
});

describe('parseNamespace: the namespace a person defines for the project', () => {
  it('turns a name into a lowercase prefix', () => {
    expect(parseNamespace(' Acme ')).toBe('acme');
    expect(parseNamespace('Acme Design')).toBe('acme-design');
  });

  it('keeps dots between parts, so a deeper namespace works', () => {
    expect(parseNamespace('Acme.UI')).toBe('acme.ui');
    expect(parseNamespace('acme..ui.')).toBe('acme.ui');
  });

  it('gives null when nothing usable was typed, which means "use the default"', () => {
    expect(parseNamespace('')).toBeNull();
    expect(parseNamespace(' !! ')).toBeNull();
  });
});
