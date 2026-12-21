import { useState } from 'react';
import { parseNamespace } from '@shared/namespaced';
import { Input } from './components/ui/input';

/**
 * The prefix of the custom kinds in the project (`acme` for `acme.widget`). It is read from the
 * documents, so it shows what is used; changing it renames every value that uses it. Where nothing
 * is custom yet, it is what new custom kinds will get. Saved when the field is left or Enter is pressed.
 */
export function NamespaceSetting(props: {
  /** What the documents use, or what was defined while they use none. Null when neither. */
  value: string | null;
  /** What new custom kinds get while there is no namespace yet. */
  fallback: string;
  /** How many values use `value`. */
  uses: number;
  onSave(namespace: string): Promise<void>;
}) {
  const [text, setText] = useState(props.value ?? '');
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const next = parseNamespace(text) ?? '';
    // Nothing typed means no change: there is always a namespace in use.
    setText(next || (props.value ?? ''));
    if (!next || next === props.value) return;
    try {
      setError(null);
      await props.onSave(next);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="namespace-setting">
      <label htmlFor="project-namespace">Namespace</label>
      <Input
        id="project-namespace"
        value={text}
        placeholder={props.fallback}
        aria-invalid={error ? true : undefined}
        aria-describedby="project-namespace-help"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => void save()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
      <p id="project-namespace-help">
        {error ??
          (props.uses > 0
            ? `Used by ${props.uses} ${props.uses === 1 ? 'value' : 'values'}. Changing it renames them in every file.`
            : `Added in front of the custom kinds you create: "${parseNamespace(text) ?? props.fallback}.widget".`)}
      </p>
    </div>
  );
}
