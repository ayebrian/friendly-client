// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { apiPath, renderApp } from './render-app.test-utils';

const person = (id: number, nickname: string) => ({
  id,
  accessHash: `user-${id}`,
  nickname,
  friendship: 'friends',
});
const self = person(1, 'Alex');
const vera = person(2, 'Vera');
const stranger = person(5, 'Nina');
const post = (id: number, owner: object, markdown: string, extra: object = {}) => ({
  type: 'plain',
  id,
  accessHash: `hash-${id}`,
  owner,
  rich: { markdown, entities: {} },
  instant: '2026-12-01T12:00:00Z',
  private: false,
  sharedBy: [] as object[],
  newUnreadId: null as number | null,
  ...extra,
});
type Post = ReturnType<typeof post>;

let posts: Post[];
let upstream: Post[];
let requests: string[];
/** Holds the answer to a share back, as a slow server does. */
let hold: Promise<void> | undefined;
let rejected: boolean;
let shareSignal: AbortSignal | null | undefined;

beforeEach(() => {
  posts = [];
  upstream = [];
  hold = undefined;
  rejected = false;
  shareSignal = undefined;
  requests = [];
  localStorage.setItem('friendly.session.v2', JSON.stringify({ id: 1, accessHash: 'user-1' }));
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (url, options) => {
      const path = apiPath(url);
      if (options?.method === 'POST') requests.push(path);
      if (path === '/users/details2') return Response.json({ user: self, commonFriends: null });
      if (path === '/network/details') return Response.json({ friends: [vera] });
      if (path === '/activity/list') return Response.json({ data: [], nextId: null });
      if (path === '/community/list') return Response.json({ data: posts, nextId: null });
      const thread = /^\/community\/2\/(\d+)\//.exec(path);
      if (thread) {
        const found = posts.find(({ id }) => id === Number(thread[1]));
        if (!found) return new Response(null, { status: 404 });
        return Response.json({ post: found, upstream, replies: { data: [], nextId: null } });
      }
      const share = /^\/community\/(\d+)\/hash-\d+\/(share|unshare)$/.exec(path);
      if (share) {
        shareSignal = options?.signal;
        await hold;
        if (rejected) return new Response(null, { status: 403 });
        const target = posts.find(({ id }) => id === Number(share[1]))!;
        target.sharedBy = share[2] === 'share' ? [self, vera] : [vera];
        return new Response(null);
      }
      if (/\/read$/.test(path)) return new Response(null);
      throw new Error(`Unexpected endpoint: ${path}`);
    }),
  );
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

function open(path: string) {
  history.replaceState(null, '', path);
  renderApp(<App />);
  return userEvent.setup();
}

describe('sharing', () => {
  const sharers = (card: HTMLElement) => card.querySelector('.post-shared-by')?.textContent;

  it('shows the requested state at once and who shared after the refresh', async () => {
    posts = [post(10, stranger, 'From a stranger', { sharedBy: [vera] })];
    let answer = () => {};
    hold = new Promise((resolve) => (answer = resolve));
    const user = open('/community');
    const card = (await screen.findByText('From a stranger')).closest('article')!;
    expect(sharers(card)).toMatch(/^Shared by.*Vera$/);
    const button = within(card).getByRole('button', { name: 'Share' });
    await user.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.hasAttribute('disabled')).toBe(true);
    expect(sharers(card)).not.toContain('Alex');
    answer();
    await waitFor(() => expect(sharers(card)).toContain('Alex'));
    await waitFor(() => expect(button.hasAttribute('disabled')).toBe(false));
    await user.click(button);
    await waitFor(() => expect(sharers(card)).not.toContain('Alex'));
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(requests).toEqual(['/community/10/hash-10/share', '/community/10/hash-10/unshare']);
  });

  it('goes back and explains when Friendly rejects the share', async () => {
    posts = [post(10, stranger, 'From a stranger')];
    rejected = true;
    const user = open('/community');
    const card = (await screen.findByText('From a stranger')).closest('article')!;
    await user.click(within(card).getByRole('button', { name: 'Share' }));
    await screen.findByText('This post cannot be shared.');
    const button = within(card).getByRole('button', { name: 'Share' });
    await waitFor(() => expect(button.hasAttribute('disabled')).toBe(false));
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(sharers(card)).toBeUndefined();
  });

  it('keeps a share already requested when the reader leaves the page', async () => {
    posts = [post(10, stranger, 'From a stranger')];
    let answer = () => {};
    hold = new Promise((resolve) => (answer = resolve));
    const user = open('/community');
    const card = (await screen.findByText('From a stranger')).closest('article')!;
    await user.click(within(card).getByRole('button', { name: 'Share' }));
    await user.click(screen.getAllByRole('link', { name: /Notifications/ })[0]);
    await waitFor(() => expect(location.pathname).toBe('/activity'));
    expect(shareSignal?.aborted).toBe(false);
    answer();
    await waitFor(() => expect(posts[0].sharedBy).toHaveLength(2));
  });

  it('offers the share of the root post in a thread opened on a reply', async () => {
    posts = [post(12, vera, 'Root'), post(13, vera, 'An answer')];
    upstream = [posts[0]];
    open('/post/13/hash-13');
    const answer = (await screen.findByText('An answer')).closest('article')!;
    const root = screen.getByText('Root').closest('article')!;
    expect(within(root).getByRole('button', { name: 'Share' })).toBeTruthy();
    expect(within(answer).queryByRole('button', { name: 'Share' })).toBeNull();
  });
});
