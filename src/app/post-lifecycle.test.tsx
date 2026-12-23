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
let replies: Post[];
let requests: string[];

beforeEach(() => {
  posts = [];
  replies = [];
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
        const data = replies.map((reply) => ({ type: 'single', post: reply }));
        return Response.json({ post: found, upstream: [], replies: { data, nextId: null } });
      }
      const share = /^\/community\/(\d+)\/hash-\d+\/(share|unshare)$/.exec(path);
      if (share) {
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
  it('names who shared a post and lets the reader share it and take it back', async () => {
    posts = [post(10, stranger, 'From a stranger', { sharedBy: [vera] })];
    const user = open('/community');
    const card = (await screen.findByText('From a stranger')).closest('article')!;
    expect(card.querySelector('.shared-by')!.textContent).toBe('Vera shared');
    const button = within(card).getByRole('button', { name: 'Share' });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    await user.click(button);
    await waitFor(() =>
      expect(card.querySelector('.shared-by')!.textContent).toBe('You and Vera shared'),
    );
    expect(button.getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => expect(button.hasAttribute('disabled')).toBe(false));
    await user.click(button);
    await waitFor(() => expect(card.querySelector('.shared-by')!.textContent).toBe('Vera shared'));
    expect(requests).toEqual(['/community/10/hash-10/share', '/community/10/hash-10/unshare']);
  });

  it('offers no share on own posts, private posts and replies', async () => {
    posts = [post(10, self, 'Mine'), post(11, vera, 'Private', { private: true })];
    open('/community');
    await screen.findByText('Mine');
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    cleanup();
    posts = [post(12, vera, 'Root')];
    replies = [post(13, vera, 'An answer')];
    open('/post/12/hash-12');
    await screen.findByText('An answer');
    expect(screen.getAllByRole('button', { name: 'Share' })).toHaveLength(1);
  });
});
