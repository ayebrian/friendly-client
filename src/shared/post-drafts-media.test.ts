// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { clearAccountDrafts, keepOnlyAccountDrafts, openPostDraft } from './post-drafts';

// Node's structuredClone does not know jsdom's File and returns a plain object.
// Browsers keep File in IndexedDB, so keep the instances as a browser would.
beforeAll(() => {
  const clone = globalThis.structuredClone;
  vi.stubGlobal('structuredClone', (value: unknown) =>
    Array.isArray(value) && value.every((item) => item instanceof File) ? [...value] : clone(value),
  );
});
afterAll(() => vi.unstubAllGlobals());

const fields = { text: 'With photos', privatePost: false, recipients: [] };
const file = (name: string) => new File([name], name, { type: 'image/png' });
const names = (files: File[]) => files.map((item) => item.name);
const reopen = (userId = 1) => openPostDraft(userId, 'new');

afterEach(() => {
  clearAccountDrafts(1);
  clearAccountDrafts(2);
  localStorage.clear();
});

it('points at new files only after they are stored', async () => {
  await openPostDraft(1, 'new').save(fields, [file('first.png')]);
  const draft = reopen();
  expect(names(await draft.restoreFiles())).toEqual(['first.png']);

  const pending = draft.save({ ...fields, text: 'Changed' }, [file('second.png')]);
  // Closing the tab now must restore the previous, complete attachments.
  const interrupted = reopen();
  expect(interrupted.initial?.text).toBe('Changed');
  expect(names(await interrupted.restoreFiles())).toEqual(['first.png']);

  await pending;
  expect(names(await reopen().restoreFiles())).toEqual(['second.png']);
});

it('keeps the latest text when a file write finishes after it', async () => {
  const draft = reopen();
  const files = [file('photo.png')];
  const storing = draft.save(fields, files);
  const typing = draft.save({ ...fields, text: 'Typed while saving' }, files);
  await Promise.all([storing, typing]);
  const saved = reopen();
  expect(saved.initial?.text).toBe('Typed while saving');
  expect(names(await saved.restoreFiles())).toEqual(['photo.png']);
});

it('removes other accounts on sign-in and keeps the current one', async () => {
  await openPostDraft(1, 'new').save(fields, [file('mine.png')]);
  await openPostDraft(2, 'new').save(fields, [file('theirs.png')]);
  keepOnlyAccountDrafts(1);
  expect(names(await reopen(1).restoreFiles())).toEqual(['mine.png']);
  expect(reopen(2).initial).toBeUndefined();
});
