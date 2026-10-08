import { useState } from 'react';

import { useExtractActions } from '@/hooks/use-extracts';
import type { ExtractSource, ExtractSourceInput } from '@/lib/api/extracts';

import { ThemedText } from './themed-text';
import { Button, Field } from './ui';

const EXAMPLE: ExtractSourceInput = {
  name: 'Product Hunt — top launches',
  url: 'https://www.producthunt.com/',
  question: 'Find the best products launched this week and this month. For each, give the name, link, category and a short description if there is one.',
};

/** Create or edit an extract source (page URL + what to pull out of it). */
export function ExtractForm({ source, onSaved }: { source?: ExtractSource; onSaved: (id: string) => void }) {
  const actions = useExtractActions();
  const [url, setUrl] = useState(source?.url ?? '');
  const [question, setQuestion] = useState(source?.question ?? '');
  const [name, setName] = useState(source?.name ?? '');
  const busy = source ? actions.update.isPending : actions.create.isPending;
  const ready = !!url.trim() && !!question.trim();

  const save = () => {
    if (busy || !ready) return;
    const input = { name: name.trim(), url: url.trim(), question: question.trim() };
    if (source) actions.update.mutate({ id: source.id, input }, { onSuccess: () => onSaved(source.id) });
    else actions.create.mutate(input, { onSuccess: (created) => onSaved(created.id) });
  };

  return (
    <>
      <Field placeholder="Page URL — https://…" keyboardType="url" value={url} onChangeText={setUrl} autoFocus={!source} />
      <Field
        placeholder="What to extract — latest products with name, link and category…"
        value={question}
        onChangeText={setQuestion}
        multiline
        maxLength={2000}
        autoCapitalize="sentences"
        style={{ minHeight: 96, textAlignVertical: 'top' }}
      />
      <Field placeholder="Name (optional)" value={name} onChangeText={setName} maxLength={120} autoCapitalize="sentences" />
      <Button label={busy ? 'Saving…' : source ? 'Save changes' : 'Save extract'} onPress={save} disabled={busy || !ready} />
      {source ? null : (
        <>
          <Button
            label="Use an example"
            kind="plain"
            onPress={() => {
              setUrl(EXAMPLE.url);
              setQuestion(EXAMPLE.question);
              setName(EXAMPLE.name ?? '');
            }}
          />
          <ThemedText type="small" themeColor="textSecondary">
            Firecrawl reads the page and answers in Markdown. You review each answer before it’s kept.
          </ThemedText>
        </>
      )}
    </>
  );
}
