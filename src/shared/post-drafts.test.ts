// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { openPostDraft, replyDraftTimes } from './post-drafts';
import { profileSchema } from './profile-form';

afterEach(() => localStorage.clear());

it('accepts long existing bios and enforces the Friendly limit in UTF-16', () => {
  const values = {
    nickname: 'Alex',
    socialLink: '',
    interests: '',
    description: '🌊'.repeat(5120),
  };
  expect(profileSchema.parse(values)).toEqual(values);
  expect(
    profileSchema.safeParse({ ...values, description: values.description + 'a' }).success,
  ).toBe(false);
});

it('does not allow a stale tab to replace or discard a newer draft', async () => {
  const first = openPostDraft(1, 'new');
  const second = openPostDraft(1, 'new');
  const fields = {
    text: 'Private note',
    privatePost: true,
    recipients: [{ id: 2, nickname: 'Vera' }],
  };
  await first.save(fields, []);
  expect(second.clear()).toBe(false);
  await expect(second.save({ ...fields, text: 'Old content' }, [])).rejects.toThrow('another tab');
  expect(openPostDraft(1, 'new').initial).toMatchObject(fields);
  expect(openPostDraft(2, 'new').initial).toBeUndefined();
});

it('never treats a damaged private draft as public or restores it into a reply', async () => {
  const fields = {
    text: 'Private note',
    privatePost: true,
    recipients: [{ id: 2, nickname: 'Vera' }],
  };
  await openPostDraft(1, 'new').save(fields, []);
  const key = Object.keys(localStorage)[0];
  const saved = localStorage.getItem(key)!;
  localStorage.setItem(key.replace(/new$/, '12'), saved);
  expect(openPostDraft(1, 12).initial).toBeUndefined();
  for (const broken of [
    'oops',
    JSON.stringify({ ...fields, updated: 1, privatePost: undefined }),
    JSON.stringify({ ...fields, updated: 1, privatePost: false }),
  ]) {
    localStorage.setItem(key, broken);
    expect(openPostDraft(1, 'new').initial).toBeUndefined();
  }
});

it('reads reply draft times of one account only', async () => {
  const fields = { text: 'Reply', privatePost: false, recipients: [] };
  await openPostDraft(1, 4).save(fields, []);
  await openPostDraft(1, 'new').save(fields, []);
  await openPostDraft(2, 5).save(fields, []);
  expect([...replyDraftTimes(1).keys()]).toEqual([4]);
});
