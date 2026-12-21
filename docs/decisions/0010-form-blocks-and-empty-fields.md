# 0010: The entry form shows blocks, and empty fields stay out of the file

Status: accepted

## Context

The entry form listed every schema field in one flat column. Most fields of an entry are optional and
empty, so the few that matter were hard to find. We wanted a visual hierarchy without hiding fields
the schema offers, and without writing empty values into the document (rule 3: lossless round-trip).

## Decision

- **Blocks come from the schema's shape, not from field names** (rule 1). `blockOf` in
  `src/web/form/blocks.ts` decides: a `common/extensions` reference is Extensions, a `common/ref`
  reference is Relations, an object is Metadata, a list is Content, anything else is Basics. A new
  schema version lands its fields in a block with no code change; what the UI cannot render still
  falls back to the raw YAML editor.
- **A field exists in the file only when it has a value.** Blocks have no remove button. Removing the
  last field of a group drops the group (`pruneEmptyMaps` in `document.ts`; list items and the root
  are kept). The block's minimal form stays visible whether or not the file holds anything.
- **What is shown while empty is a per-viewer choice**, kept in `localStorage` (`dsds-studio.fields`,
  `dsds-studio.blocks`), never in the document or the project. A field is shown if it has a value, is
  required, or is pinned through the block's Manage dialog. Pins are keyed by entry kind and schema
  path with list positions dropped, so all sections or relations share one choice.
- **Manage appears only where there is something to choose**: more than one choosable row, or a row
  with children. A single optional field gets an Add/Hide button instead (UUID).
- **Adding is a header action** of the block or field: sections by kind, relations by field, and a
  record that the schema also allows as a list (`status`) gains "Add status", turning one record into
  a list. A list of one stays a list.
- **Depth is shown by alternating backgrounds**, tokens only: nested groups and list items swap between
  surface and background so levels read apart whether they are lists or groups.
- **Field order inside Metadata** is not defined by the schema or the style guide (it comes from two
  schema files). We show plain values first, then groups.

## Consequences

Pins are per browser, so a colleague sees their own choice; nothing about them is versioned. Hiding
an empty field never changes a document, so snapshots and diffs stay clean. A turned single status
loses YAML comments inside that one record. The depth backgrounds depend on selectors in
`forms.css`; a new nesting wrapper must join them.
