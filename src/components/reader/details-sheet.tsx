import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';

import { ArticleCollections } from '@/components/collections/collection-picker';
import { NextInUpNext } from '@/components/collections/next-in-up-next';
import { ReadImageText } from '@/components/reader/read-image-text';
import { KindleActions } from '@/components/reader/kindle-actions';
import { Button, Chip, ChipRow, Field, Sheet } from '@/components/ui';
import { useFolders } from '@/hooks/use-library';
import type { LocalItem } from '@/lib/db/items';
import { addTag, removeTag, setArchived, setFolder, setNote } from '@/lib/library-actions';

type Props = { visible: boolean; item: LocalItem; onClose: () => void; onDelete: () => void };

/** Archive, tags, folder, collections, note and link actions for one article. */
export function DetailsSheet({ visible, item, onClose, onDelete }: Props) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Details">
      {/* Mounted per opening, so the note draft starts from the saved note each time. */}
      {visible ? <Details item={item} onClose={onClose} onDelete={onDelete} /> : null}
    </Sheet>
  );
}

function Details({ item, onClose, onDelete }: Omit<Props, 'visible'>) {
  const { data: folders = [] } = useFolders();
  const [note, setDraftNote] = useState(item.note);
  const [newTag, setNewTag] = useState('');

  return (
    <>
      <NextInUpNext articleId={item.id} onOpen={onClose} />
      <Button
        label={item.archived ? 'Move to inbox' : 'Archive'}
        kind="plain"
        icon={item.archived ? 'arrow-undo-outline' : 'archive-outline'}
        onPress={() => {
          void setArchived([item.id], !item.archived);
          onClose();
        }}
      />
      <ReadImageText id={item.id} contentHtml={item.contentHtml} />
      <ChipRow>
        {item.tags.map((t) => (
          <Chip key={t} label={`#${t} ✕`} selected onPress={() => void removeTag(item.id, t)} />
        ))}
      </ChipRow>
      <Field
        placeholder="Add a tag"
        value={newTag}
        onChangeText={setNewTag}
        returnKeyType="done"
        onSubmitEditing={() => {
          void addTag(item.id, newTag.replace(/^#/, ''));
          setNewTag('');
        }}
      />
      {folders.length ? (
        <ChipRow>
          <Chip label="No folder" selected={item.folderId === null} onPress={() => void setFolder(item.id, null)} />
          {folders.map((f) => (
            <Chip key={f.id} label={f.name} selected={item.folderId === f.id} onPress={() => void setFolder(item.id, f.id)} />
          ))}
        </ChipRow>
      ) : null}
      <ArticleCollections articleId={item.id} />
      <Field placeholder="Note on this article" value={note} onChangeText={setDraftNote} multiline />
      <Button
        label="Save note"
        onPress={() => {
          if (note !== item.note) void setNote(item.id, note.trim());
          onClose();
        }}
      />
      <Button
        label="Copy link"
        kind="plain"
        icon="link-outline"
        onPress={() => {
          void Clipboard.setStringAsync(item.url);
          onClose();
        }}
      />
      <Button label="Open original" kind="plain" icon="open-outline" onPress={() => WebBrowser.openBrowserAsync(item.url)} />
      <KindleActions item={item} onClose={onClose} />
      <Button
        label="Delete article"
        kind="danger"
        onPress={() => {
          onClose();
          onDelete();
        }}
      />
    </>
  );
}
