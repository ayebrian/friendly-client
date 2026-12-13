// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from './App';
import { apiPath, renderApp } from './render-app.test-utils';

const instant = '2026-12-11T12:00:00Z';
const owner = { id: 2, accessHash: 'vera-hash', nickname: 'Vera', interests: [] };
const post = (id: number, markdown: string, visibility?: boolean) => ({
  type: 'plain',
  id,
  accessHash: `hash-${id}`,
  instant,
  owner,
  rich: { markdown, entities: {} },
  ...(visibility !== undefined ? { private: visibility } : {}),
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

it('marks private API posts in the feed, thread and activity while keeping public and legacy posts unmarked', async () => {
  localStorage.setItem('friendly.session.v2', JSON.stringify({ id: 1, accessHash: 'self' }));
  history.replaceState(null, '', '/community');
  const privatePost = post(10, 'A private plan', true);
  const publicPost = post(11, 'An open invitation', false);
  const legacyPost = post(12, 'A post without a visibility flag');
  const privateReply = post(13, 'A private reply', true);
  const deletedPrivate = { type: 'deleted', id: 14, accessHash: 'gone', instant, private: true };
  const fetcher = vi.fn<typeof fetch>(async (url) => {
    switch (apiPath(url)) {
      case '/community/list':
        return Response.json({ data: [privatePost, publicPost, legacyPost], nextId: null });
      case '/community/10/hash-10/read':
        return new Response(null, { status: 200 });
      case '/community/2/10/hash-10':
        return Response.json({
          post: privatePost,
          upstream: [],
          replies: {
            data: [{ type: 'thread', thread: [privateReply, deletedPrivate] }],
            nextId: null,
          },
        });
      case '/activity/list':
        return Response.json({
          data: [
            { type: 'mention', id: 1, instant, isRead: true, post: privatePost },
            { type: 'new_reply', id: 2, instant, isRead: true, post: publicPost },
            {
              type: 'indirect_replies',
              id: 3,
              instant,
              isRead: true,
              post: legacyPost,
              commonDenominator: privateReply,
            },
          ],
          nextId: null,
        });
      default:
        throw new Error(`Unexpected endpoint: ${apiPath(url)}`);
    }
  });
  vi.stubGlobal('fetch', fetcher);
  const user = userEvent.setup();
  renderApp(<App />);

  const lock = { name: 'Private post' };
  const privateCard = (await screen.findByText('A private plan')).closest('article')!;
  expect(within(privateCard).getByRole('img', lock)).toBeTruthy();
  expect(
    within(screen.getByText('An open invitation').closest('article')!).queryByRole('img', lock),
  ).toBeNull();
  expect(
    within(screen.getByText('A post without a visibility flag').closest('article')!).queryByRole(
      'img',
      lock,
    ),
  ).toBeNull();

  await user.click(within(privateCard).getByRole('link', { name: /in a thread/ }));
  await screen.findByRole('heading', { name: 'Thread' });
  await waitFor(() => {
    for (const id of [10, 13, 14]) {
      expect(within(document.getElementById(`post-${id}`)!).getByRole('img', lock)).toBeTruthy();
    }
  });

  await user.click(screen.getByRole('link', { name: 'Notifications' }));
  const mention = (await screen.findByText('mentioned you in a post')).closest('li')!;
  expect(within(mention).getByRole('img', lock)).toBeTruthy();
  expect(
    within(screen.getByText('replied to your post').closest('li')!).queryByRole('img', lock),
  ).toBeNull();
  expect(
    within(screen.getByText('New replies').closest('li')!).getByRole('img', lock),
  ).toBeTruthy();
});
