import { openDB, type DBSchema } from 'idb';
import { z } from 'zod';

const prefix = (userId: number) => `friendly.draft.v1.${userId}.`;
export type DraftTarget = 'new' | number;

export const draftFields = z.object({
  text: z.string(),
  privatePost: z.boolean(),
  recipients: z.array(z.object({ id: z.number().int().positive(), nickname: z.string() })),
});
export type DraftFields = z.infer<typeof draftFields>;

const savedDraft = draftFields.extend({
  mediaId: z.string().min(1).optional(),
  updated: z.number(),
});
type SavedDraft = z.infer<typeof savedDraft>;

interface DraftMedia extends DBSchema {
  files: { key: [number, string]; value: File[] };
}

const openMedia = () =>
  openDB<DraftMedia>('friendly.draft-media', 1, {
    upgrade(db) {
      db.createObjectStore('files');
    },
  });

async function withMedia<T>(run: (db: Awaited<ReturnType<typeof openMedia>>) => Promise<T>) {
  const db = await openMedia();
  try {
    return await run(db);
  } finally {
    db.close();
  }
}

function deleteMedia(key: [number, string] | IDBKeyRange) {
  void withMedia((db) => db.delete('files', key)).catch(() => {});
}

export function clearAccountDrafts(userId: number) {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(prefix(userId))) localStorage.removeItem(key);
    }
  } catch {
    /* Storage may be disabled. Sign-out must still complete. */
  }
  if (typeof IDBKeyRange !== 'undefined') {
    deleteMedia(IDBKeyRange.bound([userId], [userId, '\uffff']));
  }
}

function parse(raw: string | null, target: DraftTarget): SavedDraft | undefined {
  if (!raw) return;
  try {
    const draft = savedDraft.parse(JSON.parse(raw));
    // Never reinterpret a private or damaged draft as a public post or reply.
    if (draft.privatePost ? target !== 'new' : draft.recipients.length > 0) return;
    return draft;
  } catch {
    return;
  }
}

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function replyDraftTime(userId: number, postId: number) {
  return parse(read(prefix(userId) + postId), postId)?.updated;
}

/** One editor owns its last saved revision. A stale tab must not erase a newer draft. */
export function openPostDraft(userId: number, target: DraftTarget) {
  const key = prefix(userId) + target;
  let revision = read(key);
  const initial = parse(revision, target);
  let mediaId = initial?.mediaId;
  let files: File[] = [];
  let writing = Promise.resolve();
  function clear() {
    try {
      if (localStorage.getItem(key) !== revision) return false;
      localStorage.removeItem(key);
      revision = null;
      if (mediaId) deleteMedia([userId, mediaId]);
      files = [];
      mediaId = undefined;
      writing = Promise.resolve();
      return true;
    } catch {
      return false;
    }
  }

  return {
    initial,
    clear,
    async restoreFiles() {
      if (!initial?.mediaId) return [];
      const id = initial.mediaId;
      const saved = await withMedia((db) => db.get('files', [userId, id]));
      if (!saved?.length || !saved.every((file) => file instanceof File))
        throw new Error('Draft media unavailable');
      files = saved;
      return saved;
    },
    async save(fields: DraftFields, next: File[]) {
      if (localStorage.getItem(key) !== revision) throw new Error('Draft changed in another tab');
      const changed =
        (!!mediaId && !next.length) ||
        files.length !== next.length ||
        files.some((file, i) => file !== next[i]);
      const nextId = changed ? (next.length ? crypto.randomUUID() : undefined) : mediaId;
      const raw = JSON.stringify({ ...fields, mediaId: nextId, updated: Date.now() });
      localStorage.setItem(key, raw);
      revision = raw;
      if (changed) {
        const previous = mediaId;
        mediaId = nextId;
        files = next;
        writing = (async () => {
          if (nextId) {
            await withMedia((db) => db.put('files', next, [userId, nextId]));
            if (nextId !== mediaId) deleteMedia([userId, nextId]);
          }
        })();
        if (previous) deleteMedia([userId, previous]);
      }
      await writing;
    },
  };
}
