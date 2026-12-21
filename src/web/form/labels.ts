/** Words that are written in capitals, wherever they appear in a field's name. */
const ACRONYMS = new Set(['id', 'uuid', 'url', 'uri', 'html', 'css', 'api', 'json', 'yaml']);

/**
 * A field's name as a label for people, in sentence case: `sourceFiles` is "Source files",
 * `deprecationNotice` is "Deprecation notice", `uuid` is "UUID". Only what is shown changes; the
 * document keeps the schema's key.
 */
export function sentenceCase(key: string): string {
  const words = key
    .replace(/^\$/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase());
  const text = words.map((w) => (ACRONYMS.has(w) ? w.toUpperCase() : w)).join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** `sections` as "section", `relations` as "relation", `alternatives` as "alternative". */
export const singular = (key: string): string =>
  sentenceCase(key)
    .toLowerCase()
    .replace(/ies$/, 'y')
    .replace(/(?<![su])s$/, '');
