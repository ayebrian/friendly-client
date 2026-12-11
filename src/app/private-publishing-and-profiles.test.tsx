// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from './App';
import { apiPath, renderApp } from './render-app.test-utils';

const self = { id: 1, accessHash: 'self', nickname: 'Alex' };
const friend = { id: 2, accessHash: 'friend', nickname: 'Vera', friendship: 'friends' };
const stranger = { id: 3, accessHash: 'stranger', nickname: 'Robin', friendship: 'none' };
const instant = '2026-12-11T12:00:00Z';
const post = (id: number, owner: typeof self, markdown: string, isPrivate = false) => ({
  id,
  owner,
  instant,
  accessHash: `hash-${id}`,
  private: isPrivate,
  rich: { markdown, entities: {} },
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

function show(path: string, fetcher: typeof fetch) {
  localStorage.setItem('friendly.session.v2', JSON.stringify(self));
  history.replaceState(null, '', path);
  vi.stubGlobal('fetch', fetcher);
  return { user: userEvent.setup(), ...renderApp(<App />) };
}

it('requires explicit private recipients, preserves them on failure, and never retries publicly', async () => {
  const created = post(10, self, 'A quiet plan', true);
  let submissions: unknown[] = [];
  const fetcher = vi.fn<typeof fetch>(async (url, options) => {
    switch (apiPath(url)) {
      case '/activity/list':
        return Response.json({ data: [], nextId: null });
      case '/network/details':
        return Response.json({ friends: [friend] });
      case '/community':
        submissions = [...submissions, JSON.parse(String(options?.body))];
        return submissions.length === 1
          ? new Response(null, { status: 409 })
          : Response.json(created);
      case '/community/2/10/hash-10':
        return Response.json({ post: created, upstream: [], replies: { data: [], nextId: null } });
      default:
        throw new Error(apiPath(url));
    }
  });
  const { user } = show('/compose', fetcher);
  await user.type(await screen.findByRole('textbox', { name: 'New post' }), 'A quiet plan');
  await user.click(screen.getByRole('button', { name: 'Private post' }));
  await user.click(screen.getByRole('button', { name: 'Post privately' }));
  await screen.findByText('Choose at least one friend.');
  expect(submissions).toHaveLength(0);
  await user.click(await screen.findByRole('button', { name: 'Vera' }));
  await user.click(screen.getByRole('textbox', { name: 'Find friends' }));
  await user.keyboard('{Enter}');
  expect(submissions).toHaveLength(0);
  await user.click(screen.getByRole('button', { name: 'Post privately' }));
  await screen.findByText(/A mention in this post is no longer available/);
  expect(screen.getByRole('textbox', { name: 'New post' }).textContent).toBe('A quiet plan');
  expect(screen.getByRole('button', { name: 'Vera' }).getAttribute('aria-pressed')).toBe('true');
  await user.click(screen.getByRole('button', { name: 'Post privately' }));
  await screen.findByRole('heading', { name: 'Thread' });
  await screen.findByRole('img', { name: 'Private post' });
  const expected = {
    private: true,
    rich: {
      markdown: '![](friendly://entity?id=0)\n\nA quiet plan',
      entities: { '0': { type: 'mention', userId: 2 } },
    },
  };
  expect(submissions).toEqual([expected, expected]);
});

it('loads and paginates friend profiles, loads the signed-in profile, and skips non-friends', async () => {
  const fetcher = vi.fn<typeof fetch>(async (url) => {
    switch (apiPath(url)) {
      case '/activity/list':
        return Response.json({ data: [], nextId: null });
      case '/users/details2':
        return Response.json({ user: self });
      case '/network/details':
        return Response.json({ friends: [friend] });
      case '/users/details2/2/friend':
        return Response.json({ user: friend });
      case '/users/details2/3/stranger':
        return Response.json({ user: stranger });
      case '/community/from/2/friend':
        return Response.json({
          data: [post(11, friend, 'Vera’s first post', true)],
          nextId: 'next',
        });
      case '/community/from/2/friend/next':
        return Response.json({ data: [post(12, friend, 'Vera’s older post')], nextId: null });
      case '/community/from/1/self':
        return Response.json({ data: [post(13, self, 'Alex’s post')], nextId: null });
      default:
        throw new Error(apiPath(url));
    }
  });
  const { user } = show('/people/2/friend', fetcher);
  await screen.findByText('Vera’s first post');
  const posts = screen.getByRole('region', { name: 'Profile posts' });
  expect(within(posts).getByRole('img', { name: 'Private post' })).toBeTruthy();
  await user.click(within(posts).getByRole('button', { name: 'More posts' }));
  await within(posts).findByText('Vera’s older post');
  expect(within(posts).getByText('Vera’s first post')).toBeTruthy();
  await user.click(screen.getByRole('link', { name: 'My profile' }));
  await screen.findByText('Alex’s post');
  expect(screen.queryByText('Vera’s first post')).toBeNull();
  cleanup();
  show('/people/3/stranger', fetcher);
  await screen.findByRole('heading', { name: 'Robin' });
  expect(screen.queryByRole('region', { name: 'Profile posts' })).toBeNull();
  expect(fetcher.mock.calls.map(([url]) => apiPath(url))).not.toContain(
    '/community/from/3/stranger',
  );
});
