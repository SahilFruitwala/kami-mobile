import type { OutboxOp } from '@/lib/db/outbox';

/** Human label for a queued write, e.g. "Archive" or "Rename folder “Work”". */
export function describeOp(op: OutboxOp): string {
  switch (op.kind) {
    case 'item.upsert':
      return 'Save article';
    case 'item.delete':
      return 'Delete article';
    case 'folder.add':
      return `Create folder “${op.name}”`;
    case 'folder.rename':
      return `Rename folder to “${op.name}”`;
    case 'folder.remove':
      return 'Delete folder';
    case 'item.patch': {
      const p = op.patch;
      const parts: string[] = [];
      if (p.archived !== undefined) parts.push(p.archived ? 'Archive' : 'Move to inbox');
      if (p.favorited !== undefined) parts.push(p.favorited ? 'Favorite' : 'Unfavorite');
      if (p.note !== undefined) parts.push('Edit note');
      if (p.folderId !== undefined) parts.push(p.folderId ? 'Move to folder' : 'Remove from folder');
      if (p.tags || p.tagOps?.length) parts.push('Edit tags');
      if (p.highlights || p.highlightOps?.length) parts.push('Edit highlights');
      return parts.join(', ') || 'Update article';
    }
  }
}
