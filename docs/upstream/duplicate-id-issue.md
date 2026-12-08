# DSDS-04 doesn't catch an id declared in two files of one project

## Summary

`DSDS-04` ("Entry and shared ids are unique within a document") only checks one document. If two
documents in the same project declare the same entry `id`, `validate.js` reports nothing, even when
the files are validated in one run and linked with `rel: file`. `resolve.js` does notice
(`duplicate-entry`), but the validator and the rule catalog never mention it.

Reproduced on v0.23.1, v0.23.2, v0.24.0 and `main` at 42abcfc (0.25.0).

## Reproduction

1. `base.dsds.json`: `entries` has a token with `"id": "color.action.primary"`, and the document
   links to a second file with `"refs": [{ "href": "./entries/badge.dsds.json", "rel": "file" }]`.
2. `entries/badge.dsds.json`: a standalone component, also `"id": "color.action.primary"`.
3. Run `node scripts/validate/validate.js base.dsds.json entries/badge.dsds.json`.

## Actual

- Both files pass. The same duplicate inside one document gives
  `[DSDS-04] id "color.action.primary" is declared more than once in this document`.
- `resolveProject` reports `duplicate-entry` and keeps only the first definition. The second entry
  is missing from the resolved output.

## Expected

Either of these would help:

1. The validator reports the cross-file duplicate as an error, by extending DSDS-04 to "within a
   project" or with a new rule id. DSDS-08 already looks across the whole project.
2. Or the docs state that DSDS-04 is per document and that the resolver's `duplicate-entry` is the
   project-level check, so tools know to run the resolver.

## Why it matters

Splitting a system into one file per entry is a documented pattern, and that is where cross-file
duplicates happen, for example after copying a file. A tool or CI job that only runs the validator
sees a clean result while the project loses an entry.
