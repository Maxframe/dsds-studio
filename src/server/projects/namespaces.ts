import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inferNamespace } from '@shared/namespaced';
import { namespaceOf, namespacedValues, SchemaBundle, type JsonSchema } from '@shared/schema';
import type { EditOp } from '@shared/types';
import { applyOpsToFile } from '../documents/edit';
import { PACKS_DIR } from '../packs';
import type { Project } from './project';

interface Use {
  file: string;
  abs: string;
  pointer: string;
  value: string;
}

/** Every namespaced custom value in the project, in every document, found through the pack's schema. */
function usesIn(project: Project): Use[] {
  const match = project.pack();
  if (!match) return [];
  const bundle = new SchemaBundle(
    JSON.parse(
      readFileSync(join(PACKS_DIR, match.pack.version, 'schema/dsds.bundled.schema.json'), 'utf8'),
    ) as JsonSchema,
  );
  return project.documents.flatMap((d) =>
    namespacedValues(bundle, d.doc.toValue(), d.doc.isBaseDocument).map((u) => ({
      ...u,
      file: d.path,
      abs: d.absPath,
    })),
  );
}

/** The namespace the project's documents use most, and how many values use it. */
export function usedNamespace(project: Project): { namespace: string | null; uses: number } {
  const values = usesIn(project).map((u) => u.value);
  const namespace = inferNamespace(values);
  return {
    namespace,
    uses: namespace ? values.filter((v) => namespaceOf(v) === namespace).length : 0,
  };
}

/** Change `from` to `to` in every value that uses it. Returns how many values changed. */
export function renameNamespace(project: Project, dir: string, from: string, to: string): number {
  const byFile = new Map<string, { abs: string; ops: EditOp[] }>();
  let count = 0;
  for (const u of usesIn(project)) {
    if (namespaceOf(u.value) !== from) continue;
    const entry = byFile.get(u.file) ?? { abs: u.abs, ops: [] };
    entry.ops.push({ op: 'set', pointer: u.pointer, value: `${to}${u.value.slice(from.length)}` });
    byFile.set(u.file, entry);
    count++;
  }
  for (const { abs, ops } of byFile.values()) applyOpsToFile(dir, abs, ops);
  return count;
}
