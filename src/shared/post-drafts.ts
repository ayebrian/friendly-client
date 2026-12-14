import { openDB, type DBSchema } from 'idb';
import { z } from 'zod';

const root = 'friendly.draft.v1.';
const prefix = (userId: number) => `${root}${userId}.`;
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

function removeDrafts(keep: (key: string) => boolean) {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(root) && !keep(key)) localStorage.removeItem(key);
    }
  } catch {
    /* Storage may be disabled. Sign-in and sign-out must still complete. */
  }
}

/** Explicit sign-out removes the account's drafts, files included. */
export function clearAccountDrafts(userId: number) {
  removeDrafts((key) => !key.startsWith(prefix(userId)));
  if (typeof IDBKeyRange !== 'undefined') {
    deleteMedia(IDBKeyRange.bound([userId], [userId, '\uffff']));
  }
}

/**
 * An expired session keeps its drafts for the next sign-in to the same account.
 * Another account signing in on this browser removes them.
 */
export function keepOnlyAccountDrafts(userId: number) {
  removeDrafts((key) => key.startsWith(prefix(userId)));
  if (typeof IDBKeyRange !== 'undefined') {
    deleteMedia(IDBKeyRange.upperBound([userId], true));
    deleteMedia(IDBKeyRange.lowerBound([userId, '\uffff'], true));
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

/** Update times of the account's reply drafts, read in one pass for a whole thread. */
export function replyDraftTimes(userId: number) {
  const times = new Map<number, number>();
  let keys: string[] = [];
  try {
    keys = Object.keys(localStorage);
  } catch {
    return times;
  }
  for (const key of keys) {
    if (!key.startsWith(prefix(userId))) continue;
    const postId = Number(key.slice(prefix(userId).length));
    if (!Number.isSafeInteger(postId)) continue;
    const updated = parse(read(key), postId)?.updated;
    if (updated) times.set(postId, updated);
  }
  return times;
}

/**
 * One editor owns its last saved revision. A stale tab must not erase a newer draft.
 * localStorage only points at files that IndexedDB already holds, so an interrupted write
 * restores the previous attachments instead of a missing set.
 */
export function openPostDraft(userId: number, target: DraftTarget) {
  const key = prefix(userId) + target;
  let revision = read(key);
  const initial = parse(revision, target);
  /** The file set the saved record points at. */
  let stored = initial?.mediaId;
  /** The file set the editor holds now; it differs from `stored` while a write is pending. */
  let wanted = initial?.mediaId;
  let files: File[] = [];
  let latest: DraftFields | undefined;
  let writing = Promise.resolve();

  function write(fields: DraftFields) {
    if (localStorage.getItem(key) !== revision) throw new Error('Draft changed in another tab');
    const raw = JSON.stringify({ ...fields, mediaId: stored, updated: Date.now() });
    localStorage.setItem(key, raw);
    revision = raw;
  }

  function clear() {
    try {
      if (localStorage.getItem(key) !== revision) return false;
      localStorage.removeItem(key);
    } catch {
      return false;
    }
    revision = null;
    for (const id of new Set([stored, wanted])) if (id) deleteMedia([userId, id]);
    stored = wanted = latest = undefined;
    files = [];
    writing = Promise.resolve();
    return true;
  }

  async function store(id: string, next: File[]) {
    await withMedia((db) => db.put('files', next, [userId, id]));
    // A newer file set, a cleared draft or another tab made this write obsolete.
    if (wanted !== id || !latest) return deleteMedia([userId, id]);
    const previous = stored;
    stored = id;
    try {
      write(latest);
    } catch (error) {
      stored = previous;
      deleteMedia([userId, id]);
      throw error;
    }
    if (previous) deleteMedia([userId, previous]);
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
      if (wanted === id) files = saved;
      return saved;
    },
    async save(fields: DraftFields, next: File[]) {
      const changed =
        (!!wanted && !next.length) ||
        files.length !== next.length ||
        files.some((file, i) => file !== next[i]);
      latest = fields;
      if (changed) {
        files = next;
        wanted = next.length ? crypto.randomUUID() : undefined;
        if (!wanted && stored) {
          // Dropping every file needs no new write: point at nothing, then remove the old set.
          const previous = stored;
          stored = undefined;
          write(fields);
          deleteMedia([userId, previous]);
          return writing;
        }
      }
      write(fields);
      if (changed && wanted) writing = store(wanted, next);
      await writing;
    },
  };
}
