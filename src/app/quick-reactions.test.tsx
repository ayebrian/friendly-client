// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiPath, renderApp, renderFixtureApp } from './render-app.test-utils';
import { App } from './App';
import {
  defaultQuickReactions,
  isSingleEmoji,
  maxQuickReactions,
  readQuickReactions,
} from '../shared/quick-reactions';

const setKey = (id: number) => `friendly.reactions.v1.${id}`;
const link = 'friendly.session.v2';
const input = (editor: HTMLElement, value: string) => {
  editor.textContent = value;
  fireEvent.input(editor);
};
const panel = () => within(screen.getByRole('group', { name: 'Quick reactions' }));
const shownSet = () =>
  panel()
    .queryAllByRole('button', { name: /^(React with|Insert) / })
    .map((button) => button.getAttribute('aria-label')!.replace(/^(React with|Insert) /, ''));

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

async function openReply() {
  const user = userEvent.setup();
  history.replaceState(null, '', '/post/10/fixture-post-10');
  const view = renderFixtureApp(<App />);
  await screen.findByText('Who is joining us?');
  await user.click(
    within(document.getElementById('post-10')!).getByRole('button', { name: 'Reply' }),
  );
  const editor = await screen.findByRole('textbox', { name: 'Reply to Alex' });
  return { user, editor, ...view };
}

describe('quick reactions', () => {
  it('sends an emoji as the whole reply in one tap when nothing is written', async () => {
    const { user, fixture } = await openReply();
    const publish = vi.spyOn(fixture.gateway, 'publish');
    expect(shownSet()).toEqual(defaultQuickReactions);
    await user.click(panel().getByRole('button', { name: 'React with 🔥' }));
    await waitFor(() => expect(publish).toHaveBeenCalledTimes(1));
    expect(publish.mock.calls[0][0]).toBe('🔥');
    expect(publish.mock.calls[0][1]).toMatchObject({ id: 10 });
    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: 'Reply to Alex' })).toBeNull(),
    );
  });

  it('inserts into written text and media replies instead of sending', async () => {
    const { user, editor, fixture } = await openReply();
    const publish = vi.spyOn(fixture.gateway, 'publish');
    input(editor, 'See you there ');
    await user.click(panel().getByRole('button', { name: 'Insert 🎉' }));
    expect(editor.textContent).toBe('See you there 🎉');
    expect(publish).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect(publish).toHaveBeenCalledTimes(1));
    expect(publish.mock.calls[0][0]).toBe('See you there 🎉');
  });

  it('only inserts while editing a post', async () => {
    const user = userEvent.setup();
    history.replaceState(null, '', '/post/10/fixture-post-10');
    const { fixture } = renderFixtureApp(<App />);
    const editPost = vi.spyOn(fixture.gateway, 'editPost');
    await screen.findByText('Who is joining us?');
    await user.click(
      within(document.getElementById('post-10')!).getByRole('button', { name: 'Post options' }),
    );
    await user.click(screen.getByRole('menuitem', { name: 'Edit' }));
    const editor = await screen.findByRole('textbox', { name: 'Edit post' });
    input(editor, '');
    expect(panel().queryByRole('button', { name: /^React with/ })).toBeNull();
    await user.click(panel().getByRole('button', { name: 'Insert ❤️' }));
    expect(editor.textContent).toBe('❤️');
    expect(editPost).not.toHaveBeenCalled();
  });

  it('keeps a personal set per account that survives a reload', async () => {
    const { user, unmount, fixture } = await openReply();
    const publish = vi.spyOn(fixture.gateway, 'publish');
    await user.click(panel().getByRole('button', { name: 'Edit quick reactions' }));
    let sheet = within(await screen.findByRole('dialog', { name: 'Quick reactions' }));
    await user.click(sheet.getByRole('button', { name: '❤️', pressed: true }));
    await user.click(sheet.getByRole('button', { name: '😂', pressed: false }));
    const other = sheet.getByRole('textbox', { name: 'Other emoji' });
    await user.type(other, 'ok!');
    await user.click(sheet.getByRole('button', { name: 'Add' }));
    expect(await sheet.findByText('Only emoji can be quick reactions.')).toBeTruthy();
    await user.clear(other);
    await user.type(other, ':skul:{Enter}');
    expect(await sheet.findByText('No emoji is called :skul:.')).toBeTruthy();
    await user.clear(other);
    await user.type(other, 'hello{Enter}');
    expect(await sheet.findByText('No emoji is called hello.')).toBeTruthy();
    await user.clear(other);
    // Names work as in posts, with or without colons and spaces around them.
    await user.type(other, '🦄 🇺🇦:SKULL: pizza{Enter}');
    expect(sheet.getByRole('button', { name: '🦄', pressed: true })).toBeTruthy();
    expect(sheet.getByRole('button', { name: '🇺🇦', pressed: true })).toBeTruthy();
    expect(sheet.getByRole('button', { name: '💀', pressed: true })).toBeTruthy();
    expect(sheet.getByRole('button', { name: '🍕', pressed: true })).toBeTruthy();
    // Enter in the sheet adds the emoji and must not send the reply behind it.
    expect(publish).not.toHaveBeenCalled();
    await user.click(sheet.getByRole('button', { name: 'Save' }));
    const expected = [...defaultQuickReactions.slice(1), '😂', '🦄', '🇺🇦', '💀', '🍕'];
    await waitFor(() => expect(shownSet()).toEqual(expected));
    expect(JSON.parse(localStorage.getItem(setKey(1))!)).toEqual(expected);

    // Cancel discards changes made in the sheet.
    await user.click(panel().getByRole('button', { name: 'Edit quick reactions' }));
    sheet = within(await screen.findByRole('dialog', { name: 'Quick reactions' }));
    await user.click(sheet.getByRole('button', { name: '🦄', pressed: true }));
    await user.click(sheet.getByRole('button', { name: 'Cancel' }));
    expect(shownSet()).toEqual(expected);

    unmount();
    await openReply();
    expect(shownSet()).toEqual(expected);
    await user.click(panel().getByRole('button', { name: 'Edit quick reactions' }));
    sheet = within(await screen.findByRole('dialog', { name: 'Quick reactions' }));
    await user.click(sheet.getByRole('button', { name: 'Restore the default set' }));
    await user.click(sheet.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(shownSet()).toEqual(defaultQuickReactions));
  });

  it(`caps the set at ${maxQuickReactions} emoji and allows an empty set`, async () => {
    const { user } = await openReply();
    await user.click(panel().getByRole('button', { name: 'Edit quick reactions' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Quick reactions' }));
    for (const option of sheet.getAllByRole('button', { pressed: false })) await user.click(option);
    expect(sheet.getAllByRole('button', { pressed: true })).toHaveLength(maxQuickReactions);
    expect(sheet.getByText('Your set is full. Turn one off to add another.')).toBeTruthy();
    expect(
      sheet
        .getAllByRole('button', { pressed: false })
        .every((option) => option.matches(':disabled')),
    ).toBe(true);
    await user.type(sheet.getByRole('textbox', { name: 'Other emoji' }), '🦄{Enter}');
    expect(await sheet.findByText(`A set holds up to ${maxQuickReactions} emoji.`)).toBeTruthy();
    for (const option of sheet.getAllByRole('button', { pressed: true })) await user.click(option);
    await user.click(sheet.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(shownSet()).toEqual([]));
    expect(panel().getByRole('button', { name: 'Edit quick reactions' })).toBeTruthy();
  });

  it('follows a set changed in another tab and ignores damaged storage', async () => {
    localStorage.setItem(setKey(1), JSON.stringify(['👍', 'not emoji', '👍', 42]));
    await openReply();
    expect(shownSet()).toEqual(['👍']);
    localStorage.setItem(setKey(1), JSON.stringify(['🙏']));
    act(() =>
      window.dispatchEvent(
        new StorageEvent('storage', { key: setKey(1), storageArea: localStorage }),
      ),
    );
    expect(shownSet()).toEqual(['🙏']);
    localStorage.setItem(setKey(1), '{broken');
    expect(readQuickReactions(1)).toEqual(defaultQuickReactions);
  });

  it.each(['logout', 'switch', 'expiry'])('handles reaction sets on %s', async (mode) => {
    history.replaceState(null, '', '/community');
    localStorage.setItem(setKey(1), JSON.stringify(['🙏']));
    localStorage.setItem(setKey(10), JSON.stringify(['🦄']));
    localStorage.setItem(link, JSON.stringify({ id: 1, accessHash: 'self' }));
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (url) => {
        switch (apiPath(url)) {
          case '/activity/list':
            if (mode === 'expiry') return new Response(null, { status: 401 });
            return Response.json({ data: [], nextId: null });
          case '/network/details':
            return Response.json({ friends: [] });
          case '/community/list':
            return Response.json({ data: [], nextId: null });
          case '/users/details2':
            return Response.json({ user: { id: 1, accessHash: 'self', nickname: 'Alex' } });
          case '/auth/logout':
            return new Response(null);
          default:
            throw new Error(apiPath(url));
        }
      }),
    );
    renderApp(<App />);
    // Signing in removes the sets of every other account on this browser.
    await waitFor(() => expect(localStorage.getItem(setKey(10))).toBeNull());
    if (mode === 'logout') {
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Account menu' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
      await waitFor(() => expect(localStorage.getItem(setKey(1))).toBeNull());
    } else if (mode === 'switch') {
      await screen.findByRole('textbox', { name: 'What is happening?' });
      localStorage.setItem(link, JSON.stringify({ id: 2, accessHash: 'second' }));
      act(() =>
        window.dispatchEvent(new StorageEvent('storage', { key: link, storageArea: localStorage })),
      );
      await waitFor(() => expect(localStorage.getItem(setKey(1))).toBeNull());
    } else {
      // The same account signs in again and finds its set.
      await screen.findByText('Your session has ended. Please sign in again.');
      expect(JSON.parse(localStorage.getItem(setKey(1))!)).toEqual(['🙏']);
    }
  });
});

describe('isSingleEmoji', () => {
  it.each(['❤️', '❤', '👍🏽', '👩‍👩‍👧', '🇺🇦', '#️⃣', '🫡'])('accepts %s', (value) => {
    expect(isSingleEmoji(value)).toBe(true);
  });
  it.each(['', 'a', '1', '👍👍', ' 👍', '👍!', 'ok'])('rejects %j', (value) => {
    expect(isSingleEmoji(value)).toBe(false);
  });
});
