// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiPath, renderApp, renderFixtureApp } from './render-app.test-utils';
import { App } from './App';
import { openPostDraft } from '../shared/post-drafts';
import { maxPostLength } from '../domain/limits';

const auth = { id: 1, accessHash: 'self' };
const friend = { id: 2, accessHash: 'friend-hash', nickname: 'Vera', friendship: 'friends' };
const link = 'friendly.session.v2';
const body = '    const x = 1;\n\n**Shared**  \nhard break  ';
const blank = { text: '', privatePost: false, recipients: [] };
const initial = { ...blank, text: body };
const stored = (id: 'new' | number = 'new') => openPostDraft(1, id).initial;
const userButton = (name: string) => screen.getByRole('button', { name });
const input = (editor: HTMLElement, value: string) => {
  editor.textContent = value;
  fireEvent.input(editor);
};
afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

describe('saved drafts', () => {
  it('shares a draft across Home and Compose, restores Markdown and clears only after sending', async () => {
    const user = userEvent.setup();
    history.replaceState(null, '', '/community');
    renderFixtureApp(<App />);
    input(await screen.findByRole('textbox', { name: 'What is happening?' }), body);
    await screen.findByText('Draft saved');
    expect(stored()).toMatchObject(initial);
    await user.click(screen.getByRole('link', { name: 'New post' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect((await screen.findByRole('textbox', { name: 'New post' })).textContent).toBe(body);
    await user.click(userButton('Preview'));
    expect(document.querySelector('.composer-preview pre code')?.textContent).toContain(
      'const x = 1;',
    );
    await user.click(userButton('Post'));
    await screen.findByRole('heading', { name: 'Thread' });
    await waitFor(() => expect(stored()).toBeUndefined());
  });

  it('keeps replies on their own targets and restores the active one on reload', async () => {
    const user = userEvent.setup();
    history.replaceState(null, '', '/post/10/fixture-post-10');
    const view = renderFixtureApp(<App />);
    await screen.findByText('Who is joining us?');
    const clickReply = async (id: number) => {
      const row = within(document.getElementById('post-' + id)!);
      await user.click(row.getByRole('button', { name: /^(Reply|Continue reply)$/ }));
    };
    await clickReply(10);
    input(await screen.findByRole('textbox', { name: 'Reply to Alex' }), 'For the root');
    await screen.findByText('Draft saved');
    await clickReply(4);
    input(await screen.findByRole('textbox', { name: 'Reply to Marina' }), 'For Marina');
    await screen.findByText('Draft saved');
    expect(stored(4)?.text).toBe('For Marina');
    expect(stored(10)?.text).toBe('For the root');
    expect(stored()).toBeUndefined();
    view.unmount();
    renderFixtureApp(<App />);
    const restored = await screen.findByRole('textbox', { name: 'Reply to Marina' });
    expect(restored.textContent).toBe('For Marina');
    await user.click(userButton('Send reply'));
    await waitFor(() => expect(stored(4)).toBeUndefined());
    await clickReply(10);
    expect((await screen.findByRole('textbox', { name: 'Reply to Alex' })).textContent).toBe(
      'For the root',
    );
    await user.click(userButton('Discard'));
    await user.click(await screen.findByRole('button', { name: 'Discard draft' }));
    await waitFor(() => expect(stored(10)).toBeUndefined());
    expect(screen.getByRole('textbox', { name: 'Reply to Alex' }).textContent).toBe('');
  });

  it('does not replace a draft with an edit, including after cancellation', async () => {
    await openPostDraft(1, 'new').save(initial, []);
    const user = userEvent.setup();
    history.replaceState(null, '', '/post/10/fixture-post-10');
    renderFixtureApp(<App />);
    await screen.findByText('Who is joining us?');
    await user.click(
      within(document.getElementById('post-10')!).getByRole('button', { name: 'Post options' }),
    );
    await user.click(screen.getByRole('menuitem', { name: 'Edit' }));
    input(await screen.findByRole('textbox', { name: 'Edit post' }), 'Changes to an existing post');
    await user.click(userButton('Cancel'));
    await user.click(await screen.findByRole('button', { name: 'Discard changes' }));
    expect(stored()).toMatchObject(initial);
    expect(stored(10)).toBeUndefined();
  });

  it('recovers a private audience without displaying an unsolicited picker or sending publicly when a friend is gone', async () => {
    localStorage.setItem(link, JSON.stringify(auth));
    history.replaceState(null, '', '/compose');
    let friends = [friend];
    const submissions: unknown[] = [];
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (url, options) => {
        switch (apiPath(url)) {
          case '/activity/list':
            return Response.json({ data: [], nextId: null });
          case '/network/details':
            return Response.json({ friends });
          case '/community':
            submissions.push(JSON.parse(String(options?.body)));
            return new Response(null, { status: 409 });
          default:
            throw new Error(apiPath(url));
        }
      }),
    );
    const first = renderApp(<App />);
    const editor = await screen.findByRole('textbox', { name: 'New post' });
    input(editor, 'Just us');
    await user.click(userButton('Private post'));
    await user.click(await screen.findByRole('button', { name: 'Vera' }));
    await user.click(userButton('Done'));
    await waitFor(() => expect(stored()?.recipients).toEqual([{ id: 2, nickname: 'Vera' }]));
    expect(stored()?.privatePost).toBe(true);
    first.unmount();
    friends = [];
    const second = renderApp(<App />);
    await screen.findByText('Remove unavailable recipients before posting.');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(userButton('Post privately').hasAttribute('disabled')).toBe(true);
    expect(userButton('Private post').getAttribute('aria-pressed')).toBe('true');
    fireEvent.submit(userButton('Post privately').closest('form')!);
    expect(submissions).toEqual([]);
    second.unmount();
    friends = [friend];
    renderApp(<App />);
    await waitFor(() => expect(userButton('Post privately').hasAttribute('disabled')).toBe(false));
    await user.click(userButton('Post privately'));
    await screen.findByText(/A mention in this post/);
    expect(submissions).toEqual([
      {
        private: true,
        rich: {
          markdown: '![](friendly://entity?id=0)\n\nJust us',
          entities: { 0: { type: 'mention', userId: 2 } },
        },
      },
    ]);
    expect(stored()).toMatchObject({
      text: 'Just us',
      privatePost: true,
      recipients: [{ id: 2, nickname: 'Vera' }],
    });
  });

  it('keeps the reload warning if browser storage fails and never claims the draft is saved', async () => {
    history.replaceState(null, '', '/compose');
    renderFixtureApp(<App />);
    const editor = await screen.findByRole('textbox', { name: 'New post' });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError');
    });
    input(editor, 'Still here');
    await screen.findByText('Couldn’t save this draft locally.');
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(editor.textContent).toBe('Still here');
    expect(screen.queryByText('Draft saved')).toBeNull();
  });

  it.each(['logout', 'switch', 'expiry'])(
    'handles drafts of the old account on %s',
    async (mode) => {
      history.replaceState(null, '', '/community');
      await openPostDraft(1, 10).save(initial, []);
      await openPostDraft(10, 1).save(initial, []);
      await openPostDraft(1, 'new').save(initial, []);
      localStorage.setItem(link, JSON.stringify(auth));
      vi.stubGlobal(
        'fetch',
        vi.fn<typeof fetch>(async (url) => {
          switch (apiPath(url)) {
            case '/activity/list':
              if (mode === 'expiry') return new Response(null, { status: 401 });
              return Response.json({ data: [], nextId: null });
            case '/network/details':
              return Response.json({ friends: [friend] });
            case '/community/list':
              return Response.json({ data: [], nextId: null });
            case '/users/details2':
              return Response.json({ user: { ...auth, nickname: 'Alex' } });
            case '/auth/logout':
              return new Response(null);
            default:
              throw new Error(apiPath(url));
          }
        }),
      );
      renderApp(<App />);
      if (mode === 'logout') {
        const user = userEvent.setup();
        await user.click(await screen.findByRole('button', { name: 'Account menu' }));
        await user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
      } else if (mode === 'switch') {
        await screen.findByText('Draft saved');
        localStorage.setItem(link, JSON.stringify({ id: 2, accessHash: 'second' }));
        act(() =>
          window.dispatchEvent(
            new StorageEvent('storage', { key: link, storageArea: localStorage }),
          ),
        );
        expect(
          (await screen.findByRole('textbox', { name: 'What is happening?' })).textContent,
        ).toBe('');
      }
      // Signing in removes drafts of every other account on this browser.
      await waitFor(() => expect(openPostDraft(10, 1).initial).toBeUndefined());
      if (mode === 'expiry') {
        // The same account signs in again and finds its drafts.
        await screen.findByText('Your session has ended. Please sign in again.');
        expect(stored()).toMatchObject(initial);
        expect(stored(10)).toMatchObject(initial);
        return;
      }
      await waitFor(() => expect(stored()).toBeUndefined());
      expect(stored(10)).toBeUndefined();
    },
  );

  it('counts Markdown for recipients, rejects excess text, and recovers when shortened', async () => {
    localStorage.setItem(link, JSON.stringify(auth));
    history.replaceState(null, '', '/compose');
    const user = userEvent.setup();
    const fetcher = vi.fn<typeof fetch>(async (url) => {
      if (apiPath(url) === '/activity/list') return Response.json({ data: [], nextId: null });
      if (apiPath(url) === '/network/details') return Response.json({ friends: [friend] });
      throw new Error(apiPath(url));
    });
    vi.stubGlobal('fetch', fetcher);
    renderApp(<App />);
    const editor = await screen.findByRole('textbox', { name: 'New post' });
    input(editor, 'a'.repeat(maxPostLength));
    expect(userButton('Post').hasAttribute('disabled')).toBe(false);
    expect(screen.getByText('0 left')).toBeTruthy();
    await user.click(userButton('Private post'));
    await user.click(await screen.findByRole('button', { name: 'Vera' }));
    await user.click(userButton('Done'));
    const extra = '![](friendly://entity?id=0)\n\n'.length;
    expect(screen.getByText(extra + ' over limit')).toBeTruthy();
    expect(userButton('Post privately').hasAttribute('disabled')).toBe(true);
    input(editor, 'a'.repeat(maxPostLength - extra));
    expect(userButton('Post privately').hasAttribute('disabled')).toBe(false);
    expect(screen.getByText('0 left')).toBeTruthy();
    expect(fetcher.mock.calls.every(([url]) => apiPath(url) !== '/community')).toBe(true);
  });
});
