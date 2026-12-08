# 0009: The Files view changes the documentation folder directly

Status: accepted

## Context

A design system's documentation is a folder that people structure themselves: base documents, one
entry per file, token sources, notes. The app showed only the DSDS documents, and a new entry always
went into the first of them by path.

## Decision

- **The tree is the folder on disk**, apart from `.git`, `node_modules` and `.dsds-trash`. Symbolic
  links (a linked token folder) are listed, never followed or written through.
- **Nothing is overwritten or destroyed.** Create and move refuse an existing target; delete moves to
  `.dsds-trash`. The last document, and the last one declaring `schemaVersion`, cannot be removed.
- **Anything that is not a filled DSDS document is edited as text**, including an empty `.dsds` file.
- **The person picks where a new entry goes.** The suggestion follows the project: a kind kept one per
  file gets a new file beside the others, anything else the base document (the list holding the system
  entry). If the base lists its entry files (`rel: file`), a new one is added to that list.

## Consequences

Versions (ADR 0006) already cover every file, so tree changes can be restored; empty folders are not
part of a version. Relative paths that point at a moved or deleted file are not rewritten yet: the
validator reports the broken ones it checks.
