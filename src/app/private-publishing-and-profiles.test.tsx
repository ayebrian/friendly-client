// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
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
  vi.useRealTimers();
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
      case '/community/10/hash-10/read':
        return new Response(null, { status: 200 });
      case '/community/2/10/hash-10':
        return Response.json({ post: created, upstream: [], replies: { data: [], nextId: null } });
      default:
        throw new Error(apiPath(url));
    }
  });
  const { user } = show('/compose', fetcher);
  await user.type(await screen.findByRole('textbox', { name: 'New post' }), 'A quiet plan');
  await user.click(screen.getByRole('button', { name: 'Private post' }));
  const chooser = within(await screen.findByRole('dialog'));
  expect((await chooser.findByRole('button', { name: 'Done' })).hasAttribute('disabled')).toBe(
    true,
  );
  expect(submissions).toHaveLength(0);
  await user.click(await screen.findByRole('button', { name: 'Vera' }));
  await user.click(screen.getByRole('textbox', { name: 'Find friends' }));
  await user.keyboard('{Enter}');
  expect(submissions).toHaveLength(0);
  await user.click(chooser.getByRole('button', { name: 'Done' }));
  await user.click(screen.getByRole('button', { name: 'Preview' }));
  expect(document.querySelector('.composer-preview')?.textContent).toContain('@Vera');
  await user.click(screen.getByRole('button', { name: 'Post privately' }));
  await screen.findByText(/A mention in this post is no longer available/);
  await user.click(screen.getByRole('button', { name: 'Editor' }));
  expect(screen.getByRole('textbox', { name: 'New post' }).textContent).toBe('A quiet plan');
  expect(screen.getByRole('button', { name: 'Remove Vera' })).toBeTruthy();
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

it('keeps stale recipients visible and never publishes on Retry or with a missing friend', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const other = { ...friend, id: 8, accessHash: 'other' };
  let state = 'both';
  const submitted: unknown[] = [];
  const { user } = show('/compose', async (url, options) => {
    switch (apiPath(url)) {
      case '/activity/list':
        return Response.json({ data: [], nextId: null });
      case '/network/details':
        if (state === 'offline') return new Response(null, { status: 403 });
        return Response.json({ friends: state === 'both' ? [friend, other] : [other] });
      case '/community':
        submitted.push(JSON.parse(String(options?.body)));
        return new Response(null, { status: 409 });
      default:
        throw new Error(apiPath(url));
    }
  });
  await user.type(await screen.findByRole('textbox', { name: 'New post' }), 'A draft');
  await user.click(screen.getByRole('button', { name: 'Private post' }));
  await user.click(await screen.findByRole('button', { name: 'Vera · #2' }));
  await user.click(screen.getByRole('button', { name: 'Vera · #8' }));
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await user.click(screen.getByRole('button', { name: 'Edit recipients (2)' }));
  const dialog = within(screen.getByRole('dialog'));
  await user.click(dialog.getByRole('button', { name: 'Vera · #8' }));
  await user.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(screen.getByRole('button', { name: 'Remove Vera · #8' })).toBeTruthy();
  state = 'offline';
  vi.setSystemTime(Date.now() + 31000);
  await act(async () => {
    window.dispatchEvent(new Event('offline'));
    window.dispatchEvent(new Event('online'));
  });
  const retry = await screen.findByRole('button', { name: 'Retry' });
  expect((retry as HTMLButtonElement).type).toBe('button');
  state = 'removed';
  await user.click(retry);
  await screen.findByText('Remove unavailable recipients before posting.');
  const send = screen.getByRole('button', { name: 'Post privately' });
  expect(send.hasAttribute('disabled')).toBe(true);
  expect(submitted).toHaveLength(0);
  await user.click(screen.getByText('Vera · Unavailable'));
  await user.click(send);
  await screen.findByText(/A mention in this post is no longer available/);
  expect(submitted).toEqual([
    {
      private: true,
      rich: {
        markdown: '![](friendly://entity?id=0)\n\nA draft',
        entities: { '0': { type: 'mention', userId: 8 } },
      },
    },
  ]);
});

it('rechecks the audience after a pending upload and keeps the private draft if a friend disappears', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const NativeURL = URL;
  vi.stubGlobal(
    'URL',
    class extends NativeURL {
      static createObjectURL = () => 'blob:http://localhost/photo';
      static revokeObjectURL = vi.fn();
    },
  );
  let friends = [friend];
  let finishUpload: ((response: Response) => void) | undefined;
  const fetcher = vi.fn<typeof fetch>(async (url) => {
    switch (apiPath(url)) {
      case '/activity/list':
      case '/community/list':
        return Response.json({ data: [], nextId: null });
      case '/users/details2':
        return Response.json({ user: self });
      case '/network/details':
        return Response.json({ friends });
      case '/files/upload':
        return new Promise<Response>((resolve) => {
          finishUpload = resolve;
        });
      default:
        throw new Error(apiPath(url));
    }
  });
  const { user } = show('/community', fetcher);
  const editor = await screen.findByRole('textbox', { name: 'What is happening?' });
  await user.type(editor, 'Keep the photo');
  await user.click(screen.getByRole('button', { name: 'Private post' }));
  await user.click(await screen.findByRole('button', { name: 'Vera' }));
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await user.upload(
    screen.getByLabelText('Choose media files'),
    new File(['image'], 'photo.png', { type: 'image/png' }),
  );
  await user.click(screen.getByRole('button', { name: 'Post privately' }));
  await waitFor(() => expect(finishUpload).toBeDefined());
  friends = [];
  vi.setSystemTime(Date.now() + 31000);
  await act(async () => {
    window.dispatchEvent(new Event('offline'));
    window.dispatchEvent(new Event('online'));
  });
  await screen.findByText('Remove unavailable recipients before posting.');
  await act(async () => finishUpload!(Response.json({ id: 9, accessHash: 'photo' })));
  await screen.findByText('Review your recipients before posting.');
  expect(fetcher.mock.calls.map(([url]) => apiPath(url))).not.toContain('/community');
  expect(editor.textContent).toBe('Keep the photo');
  expect(screen.getByRole('button', { name: 'Remove photo.png' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Post privately' }).hasAttribute('disabled')).toBe(
    true,
  );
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
  await user.click(screen.getByRole('tab', { name: 'About' }));
  expect(screen.getByRole('heading', { name: 'My circle' })).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Sign-in email' })).toBeTruthy();
  await user.click(screen.getByRole('tab', { name: 'Posts' }));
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
