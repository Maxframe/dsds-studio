# Roadmap

Work top to bottom. Each item has an acceptance check; tick it only when `npm run check` passes.

## M0: Scaffold

- [x] Tooling: TypeScript, Vite, React, Hono, vitest, eslint, prettier
- [x] Design tokens + `check:tokens` guardrail
- [x] `pack:add` script, `/api/packs`
- [x] Vendor pack 0.23.1; pack test runs its validator and conformance suite green

## M1: Core

- [x] Validator adapter: validate a YAML/JSON string against a pack, return findings
      `{rule, severity, pointer, message, fix}`
- [x] Document model: parse to yaml AST, serialize; round-trip test over every `packs/*/examples`
      file (byte-stable or semantically equal)
- [x] Project model: folder of documents, follow `rel: file`, entry/shared index, resolver (backlinks)

## M2: Editor

- [x] Project list, create/open project (git init), file tree grouped by entry kind
- [x] Schema-driven form renderer with raw-YAML fallback per subtree
- [x] Entry editor: envelope, sections (add/reorder/audience), kind-specific fields, metadata
- [x] Ref picker with `entry#address` autocomplete
- [x] `dsds:` inline-link autocomplete in Markdown fields (form + code panel)
- [x] Validation panel, click to jump to field
- [x] Live code panel with two-way sync and cross-view field highlighting; remove entries
- [x] Browser walkthrough: dark and light mode, narrow widths (the code panel shrinks so the form keeps
      a usable width), scroll-to-finding from the panel
- [x] Form edits save in style-guide field order (pack's `dsds-format`, run on `file/ops`)
- [x] Lint (advisory) findings panel: the pack's `lint-docs.js` runs per project; results show as
      "Advice" under validation (ADR 0004)

## M3: Versioning

Model (ADR 0005): the draft is the uncommitted changes in the project files; saving a version
commits them with the local git CLI.

- [x] Draft state: dirty/clean indicator and "N files changed" since the last version; Discard changes
      (a new project gets an "Initial version" commit; discarded changes go to a git stash)
- [x] Quicksave (button or Ctrl/Cmd+S, auto label with timestamp) and named version (label, optional
      tag, suggested from `metadata.version`), both commits in one history; the kind is a commit
      trailer (`DSDS-Kind`)
- [x] History list from `git log`, quicksaves folded away by default, name or tag one later (a later
      name is a git note, so history is never rewritten)
- [x] Entry-level structural diff between revisions (match by `uuid`, else `id`; warn on an id that
      disappeared or changed, per Specification §3.1): "Review changes" for the draft, "Compare" for
      any version in the history
- [x] Restore revision as a new commit; with unsaved changes, ask first: quicksave, discard or cancel
      (`DSDS-Restored-From` trailer records the source)
- [x] Stamp `metadata.updated` (today, label as note) on changed entries when saving a named version
      (checkbox in the Save version popover, on by default; never for quicksaves)

## M3b: Snapshot versioning (ADR 0006, replaces the git model of ADR 0005)

Versions are app-owned snapshots of the project's documentation folder, stored in the data folder
(`DSDS_DATA`, default `data/`), never in the project and never with git. The HTTP API keeps its shape.

- [x] Snapshot store: content-addressed files plus a manifest per version (label, kind, tags, date,
      restoredFrom); draft = current files compared with the latest version
- [x] Saving, history, tag/name later, structural diff and restore run on the store; the diff reads
      revisions from snapshots
- [x] Discard and restore keep a copy first: an automatic snapshot of the unsaved state appears in the
      history (as a folded quicksave), so a discard can be undone from the UI
- [x] New projects get an "Initial version" snapshot instead of `git init`; existing projects start
      without history (their `.git` folders are left alone)
- [x] Docs: ADR 0006, ARCHITECTURE, CLAUDE.md rule 7

## M3c: Link a folder that lives elsewhere (ADR 0007)

Goal: work on the documentation inside a design system repo (tokens next to it) without Studio writing to that
repo's git. Builds on M3b: versions cover the documentation folder only and live in the data folder.

- [x] Open a folder from anywhere on disk: the server lists folders for a picker (the browser cannot
      hand out real paths); the opened folders are kept in a registry in the data folder
- [x] Setup dialog on first open: where the tokens are and where the documentation goes, with suggestions found
      by looking for `$themes.json`/`tokens.json` and existing `.dsds.yaml` files; the documentation folder is
      created with a starter document when it has none
- [x] Studio-side configuration of the linked folders (token folder, documentation folder) in the registry
- [x] Token sources resolve inside the project: an optional link `tokens/` in the documentation folder points
      at the token folder, so DSDS-11 checks `./tokens/...` paths. Nothing is copied or snapshotted
- [x] Detect a file changed from outside before overwriting it: a save of whole text (code panel) is
      refused with a 409 when the file on disk differs from what the app last read or wrote
- [x] List linked folders with their path, and stop listing one (files and versions stay)
- [x] The project's name is the design system's name (its system entry), never the folder's: the list and
      the toolbar show it, the setup dialog asks for it, and the id is made from it
- [ ] Not done: writing the two paths into the folder's `AGENTS.md`. The dialog does not create files
      in the repo beyond the starter document and the `tokens/` link; add the paths to `AGENTS.md` by hand

## Spec conformance pass

From reading every spec page (Processing, Conformance, Stability, Interoperability, Security,
Examples, Style guide, AGENTS.md, manifest, CHANGELOG) and comparing the app. Source in brackets.

- [x] Saving into a folder that does not exist returns a 500; create the folder, and name the copy of a
      standalone entry with a slash in its id (token ids) as one flat file [Interoperability §4,
      CHANGELOG 0.21.0: token ids may contain slashes]
- [x] Insert new entries and sections in the style guide's order instead of at the end (entries by kind,
      sections by kind then framing then audience; a copy joins its kind). Orders are read from the
      schema's enums, as the pack's lint does. Guideline items cannot be placed when added (their
      level is chosen afterwards), so a "Sort by level" button appears when they are out of order
      [Style guide §1, §4, §5; DSDS-18, 19, 21]
- [x] Custom kinds take a plain name: the namespace the schema requires (`acme.widget`) is added from
      the project already uses (else the system entry's id) and hidden everywhere (sidebar, kind field, diff). Reported by use
      [Style/schema: `common/id` namespaced pattern]
- [x] Namespace in Project settings: inferred from the namespaced values the documents use (found through the
      schema, not by field name), never from the system entry's id. Editing it renames every value that uses
      it, in every file. Before anything is custom, a defined one is kept in the data folder [ADR 0007]
- [x] `same-as` target picker offers only items of the same section kind [Processing §4; DSDS-25]
- [x] Warn before editing an `id` (entry ids that something points at; offers to update the pointers): published ids should not change; show what refers to it and offer
      to change the name instead [Style guide §6; Specification §3.1; CHANGELOG 0.23.0]
- [x] "Used by" panel on each entry from the resolver's `incoming` pointers [Processing §5; Conformance §2]
- [x] Show a reusing item's effective content (level, statement) from its `same-as` target
      [Processing §4; CHANGELOG 0.21.1]
- [x] Follow and show the successor of a deprecated entry or trait value, to the end of the chain, without
      choosing between several [Processing §5, §7]
- [x] Offer to declare `metadata.platforms` when creating a project (optional field on the create
      form, saved as valid ids) [Conformance §9]
- [x] `dsds:` autocomplete: skip code spans and fenced code, accept an uppercase scheme, in the form and
      in the YAML view [Processing §2.4]
- [x] Smoke test: render the form for every pack example entry and fail on a crash or an empty value
      added by an Add button [Examples page] (`tests/form-smoke.test.tsx`; blank strings are the
      deliberate starter for required text, so only `null` and `{}` count as empty)

## M3d: Navigate large projects

- [x] Group tree entries by shared id prefix (`ob.s.color.status.*`) into collapsible groups: segments
      split on `.` and `/`, single-child levels folded into one label, a lone entry stays a plain row,
      groups start closed and open on selection, each group shows its count and summed findings
      (`src/shared/idTree.ts`, `tests/id-tree.test.ts`, `tests/entry-tree.test.tsx`; ADR 0008)
- [x] Filter field above the tree (shadcn InputGroup): every word must appear in an entry's id, name or
      kind; matching groups open while it is set; Escape or the clear button restores the tree
- [x] Warn about an id declared in two files: the validation panel shows the pack resolver's
      `duplicate-entry` problem with each file, since DSDS-04 only checks one document
- [x] Left rail: Files, Entries and Project settings views of the sidebar, collapsible sidebar,
      preferences at the bottom; documents live under Files
- [x] Saving and history in the sidebar header: a split button (quicksave; menu with named version,
      review and discard) and a history button, available in every view
- [x] Files view as a folder tree of the documentation folder: create, edit, rename, move and delete
      files and folders; other text files open as text (`src/server/projects/files.ts`,
      `tests/files.test.ts`; ADR 0009)
- [x] New entry: editable id and a "Save to" choice (an existing list, or a new file holding one entry
      or a list); fixes new entries landing in an entry file and JSON copies named `.yaml`
- [x] Moving or renaming a file rewrites the relative paths that lead to it or from it; deleting a
      document drops its `rel: file` refs and other paths left pointing at nothing are listed
      (`src/server/projects/paths.ts`, `tests/path-updates.test.ts`; ADR 0009)
- [ ] The same for links written inside Markdown text (`description`, notes)
- [ ] Open/closed state of tree groups remembered per project
- [ ] Quick-open palette (Ctrl+K) to jump to any entry by id or name
- [ ] Tokens without an entry: list the token files' tokens that no entry documents (linked folders)

## M3e: Entry form blocks

Visual hierarchy of the entry form (ADR 0010). Blocks come from the schema's structure, never from
field names (rule 1).

- [x] Group an entry's top-level fields into titled blocks: Basics, Metadata, Content, Relations,
      Extensions (`src/web/form/blocks.ts`, `Block.tsx`); Basics open by default, blocks without
      content collapsed, open state remembered per viewer
- [x] Manage dialog per block: choose which fields show while empty, per viewer, by entry kind and
      schema path; works for lists and nested groups (`manageRows.ts`, `ManageFieldsDialog.tsx`,
      `pins.ts`, `tests/manage-rows.test.ts`)
- [x] Fields exist in the file only when filled: no remove button on blocks; removing a group's last
      field drops the group (`pruneEmptyMaps` in `document.ts`, `tests/document.test.ts`)
- [x] Single optional field in a block gets an "Add/Hide" ghost button instead of Manage (UUID)
- [x] Header actions: "Add section" (kind menu), "Add relation" (field menu), "Add status" for
      fields that allow one record or a list; a list of one stays a list
- [x] Nested groups as cards with depth-alternating backgrounds (white and grey), two-column
      groups, sentence-case labels from the key (`labels.ts`)
- [x] Notification dot on the validation button while errors exist
- [x] Removing the last item of a list drops the field instead of leaving `status: []`
- [ ] Verify in the browser: error dot, Add relation menu, dark mode, third nesting level

## M4: Import / export / migration

- [ ] Import file / paste / folder / zip
- [ ] Export bundled, split (zip), YAML/JSON, formatted, validation report, rendered view
- [ ] Schema upgrade flow using pack migration scripts: run `migrate-to-0.2x.js` once over all of a
      project's files (`--dry-run` first), then `dsds-format` and `dsds-validate`; never run a script on
      another's output; unmigratable data lands under `$extensions["com.dsds.migration"]`; review the
      result in the entry diff and save a version [Stability: migration guides; CHANGELOG 0.22.0]
- Scope note: the spec defines nothing about converting to other formats [Interoperability]; import and
  export stay within DSDS (YAML and JSON, bundled and split)

## M5: Future-proofing proof

- [ ] Synthetic "future" pack with a new field and kind: app handles it with zero code change

## M6: Graph view

A relationship graph over the project resolver's data (outgoing pointers plus computed `incoming`).
Prototype and research: https://claude.ai/artifact/UFfe9s2H4oXDcRPcrFnccB. Layout engine: `d3-force`
(layout only; we draw the SVG ourselves so all colour and line styling stays on tokens). Record the
dependency choice in an ADR. Reference implementation to read first: Quartz's graph component.

Approach: reuse existing open-source code (d3, Quartz's graph component and similar) so the graph
scales to large projects, and write our own only where nothing fits. Check each license before
copying code, and keep attribution. Whatever is reused must still meet the rules: colours from
tokens, a keyboard and list path, no `dsds:` `href`s.

- [ ] Graph model in `src/shared`: nodes and edges from the resolver (typed relations, plus inline
      `dsds:` links as their own filterable relation group), neighbourhood by depth (1-3) and
      direction, relation and kind filters, plus issue flags (DSDS-08 missing target, DSDS-06 `uses`
      cycle, no relations). Relation and kind lists come from the active pack's schema, never
      hardcoded; unknown values render as a generic node and a neutral dotted edge
- [ ] Graph tokens in `tokens.css` (`--color-graph-*`): kind colours and relation line styles, light and
      dark; `check:tokens` stays green
- [ ] Local graph panel beside the entry editor: depth, direction and relation filters, selection
      inspector, "re-center here"; filters are remembered separately for local and global. Nodes can
      be dragged to untangle a view; positions are not saved and reset when the view changes
- [ ] Keyboard and list alternative: Tab and arrow-key navigation, Enter selects, a Graph/List switch
      showing the same neighbourhood as a table; nodes are in-app buttons, never `dsds:` `href`s
- [ ] Issues overlay fed by the pack validator's findings (DSDS-05, -06, -08), not reimplemented; the
      Issues list jumps to the graph node and the form field
- [ ] Global graph behind the same filters, opened from the project sidebar, with "hide unlinked entries"
- [ ] Tests: graph model against `packs/*/examples` and the conformance vectors (cross-file, cycles,
      inverse); layout is deterministic for a given input
- [ ] Scale spike (before the global graph): try the reused layout and renderer on a synthetic project
      of 500 and 2000 entries; check frame rate, token styling and keyboard access. Pick the renderer
      (SVG, or canvas/WebGL if SVG is too slow) from the result and record it in the ADR. Large views
      also get a notice and filter suggestions
