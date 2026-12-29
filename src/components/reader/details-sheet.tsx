import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ArticleCollections } from '@/components/collections/collection-picker';
import { NextInUpNext } from '@/components/collections/next-in-up-next';
import { HighlightList } from '@/components/reader/highlight-list';
import { ReadImageText } from '@/components/reader/read-image-text';
import { KindleActions } from '@/components/reader/kindle-actions';
import { ShareArticle } from '@/components/reader/share-article';
import { Button, Chip, ChipRow, Field, Sheet } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useFolders } from '@/hooks/use-library';
import type { LocalItem } from '@/lib/db/items';
import { LIBRARY_LIMITS } from '@/lib/library-item';
import { addTag, removeTag, setArchived, setFolder, setNote } from '@/lib/library-actions';

type Props = {
  visible: boolean;
  item: LocalItem;
  onClose: () => void;
  onDelete: () => void;
  /** Scroll the page to a highlight. */
  onJump: (highlightId: string) => void;
};

/** Archive, share, highlights, tags, folder, collections, note and link actions for one article. */
export function DetailsSheet({ visible, item, onClose, onDelete, onJump }: Props) {
  // In this sheet, not one of its own: iOS can't open a sheet while another is closing.
  const [listing, setListing] = useState(false);
  const close = () => {
    setListing(false);
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={close} title={listing ? 'Highlights' : 'Details'}>
      {/* Mounted per opening, so the note draft starts from the saved note each time. The draft stays while the list shows. */}
      {visible ? (
        <View style={listing ? styles.hidden : styles.stack}>
          <Details item={item} onClose={close} onDelete={onDelete} onHighlights={() => setListing(true)} />
        </View>
      ) : null}
      {visible && listing ? (
        <HighlightList
          item={item}
          onBack={() => setListing(false)}
          onJump={(id) => {
            onJump(id);
            close();
          }}
        />
      ) : null}
    </Sheet>
  );
}

function Details({ item, onClose, onDelete, onHighlights }: Omit<Props, 'visible' | 'onJump'> & { onHighlights: () => void }) {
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
      <ShareArticle item={item} onClose={onClose} />
      {item.highlights.length ? <Button label={`Highlights (${item.highlights.length})`} kind="plain" icon="bookmarks-outline" onPress={onHighlights} /> : null}
      <ReadImageText id={item.id} contentHtml={item.contentHtml} />
      <ChipRow flush>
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
        <ChipRow flush>
          <Chip label="No folder" selected={item.folderId === null} onPress={() => void setFolder(item.id, null)} />
          {folders.map((f) => (
            <Chip key={f.id} label={f.name} selected={item.folderId === f.id} onPress={() => void setFolder(item.id, f.id)} />
          ))}
        </ChipRow>
      ) : null}
      <ArticleCollections articleId={item.id} />
      <Field placeholder="Note on this article" value={note} onChangeText={setDraftNote} maxLength={LIBRARY_LIMITS.note} multiline />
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

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  hidden: { display: 'none' },
});
