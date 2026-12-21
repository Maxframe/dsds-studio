import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { parseNamespace } from '@shared/namespaced';
import { dataRoot } from './snapshots';

/**
 * Studio's own settings for a project. They live in the data folder, keyed by the project's
 * folder, so nothing is added to the documents or to a repo that was opened (ADR 0007).
 */
export interface ProjectConfig {
  /** Prefix for new custom values (`acme.widget`). Null: derive it from the project. */
  namespace: string | null;
}

const fileOf = (dir: string): string =>
  join(
    dataRoot(),
    'config',
    `${basename(resolve(dir))}-${createHash('sha1').update(resolve(dir)).digest('hex').slice(0, 12)}.json`,
  );

export function readConfig(dir: string): ProjectConfig {
  const file = fileOf(dir);
  try {
    const value = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as unknown) : null;
    const typed = value && typeof value === 'object' ? (value as { namespace?: unknown }) : {};
    return {
      namespace: typeof typed.namespace === 'string' ? parseNamespace(typed.namespace) : null,
    };
  } catch {
    return { namespace: null };
  }
}

export function writeConfig(dir: string, patch: Partial<ProjectConfig>): ProjectConfig {
  const next = { ...readConfig(dir), ...patch };
  const file = fileOf(dir);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
  return next;
}
