// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { App } from './App';
import { createFixtureGateway } from './fixture-gateway.test-utils';
import { renderApp, renderFixtureApp } from './render-app.test-utils';
import * as gatewayModule from '../infrastructure/friendly-gateway';
import { Avatar } from '../shared/feedback';
import { RuntimeContext } from '../shared/runtime';
import { TooltipProvider } from '../shared/ui/tooltip';
import type { FriendlyGateway } from '../domain/gateway';

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

it('shares and unshares another member root post in the feed and hides share on own posts', async () => {
  history.replaceState(null, '', '/community');
  const { fixture } = renderFixtureApp(<App />);
  const shareSpy = vi.spyOn(fixture.gateway, 'sharePost');
  const unshareSpy = vi.spyOn(fixture.gateway, 'unsharePost');

  await screen.findByText(/What are you reading this autumn/i);
  const alexeyPost = screen.getByText(/What are you reading this autumn/i).closest('article')!;
  const ownPost = screen.getByText(/Small discoveries this week/i).closest('article')!;

  expect(within(ownPost).queryByRole('button', { name: /share/i })).toBeNull();

  const shareButton = within(alexeyPost).getByRole('button', { name: 'Share' });
  expect(shareButton.getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(shareButton);

  await waitFor(() => expect(shareSpy).toHaveBeenCalledWith(11, 'fixture-post-11'));
  const sharedButton = await within(alexeyPost).findByRole('button', { name: 'Shared' });
  expect(sharedButton.getAttribute('aria-pressed')).toBe('true');
  expect(await within(alexeyPost).findByText('Shared by')).toBeTruthy();
  expect(within(alexeyPost).getByRole('link', { name: 'Alex' })).toBeTruthy();
  await waitFor(() => expect(sharedButton.hasAttribute('disabled')).toBe(false));

  fireEvent.click(sharedButton);
  await waitFor(() => expect(unshareSpy).toHaveBeenCalledWith(11, 'fixture-post-11'));
  await within(alexeyPost).findByRole('button', { name: 'Share' });
  await waitFor(() => expect(within(alexeyPost).queryByText('Shared by')).toBeNull());
});

it('shows share on a root thread post by another member and hides it on replies and non-root threads', async () => {
  history.replaceState(null, '', '/post/11/fixture-post-11');
  renderFixtureApp(<App />);

  const mainPost = (await screen.findByText(/What are you reading this autumn/i)).closest(
    'article',
  )!;
  expect(within(mainPost).getByRole('button', { name: 'Share' })).toBeTruthy();
  const replyPost = screen.getByText(/Added the book to my list/i).closest('article')!;
  expect(within(replyPost).queryByRole('button', { name: /share/i })).toBeNull();

  cleanup();
  history.replaceState(null, '', '/post/4/fixture-post-4');
  renderFixtureApp(<App />);

  const nonRootMain = await waitFor(() => {
    const el = document.getElementById('post-4');
    if (!el) throw new Error('post-4 not rendered yet');
    return el;
  });
  expect(within(nonRootMain).queryByRole('button', { name: /share/i })).toBeNull();
});

it('shows an error toast when sharing fails', async () => {
  history.replaceState(null, '', '/community');
  const { fixture } = renderFixtureApp(<App />);
  vi.spyOn(fixture.gateway, 'sharePost').mockRejectedValueOnce(new Error('Share failed'));

  await screen.findByText(/What are you reading this autumn/i);
  const alexeyPost = screen.getByText(/What are you reading this autumn/i).closest('article')!;
  fireEvent.click(within(alexeyPost).getByRole('button', { name: 'Share' }));

  await screen.findByText('Share failed');
  expect(
    within(alexeyPost).getByRole('button', { name: 'Share' }).getAttribute('aria-pressed'),
  ).toBe('false');
});

it('hides share on private posts by another member and renders frozen sharer avatars', async () => {
  history.replaceState(null, '', '/community');
  const fixture = createFixtureGateway();
  const originalPosts = fixture.gateway.posts.bind(fixture.gateway);
  vi.spyOn(fixture.gateway, 'posts').mockImplementation(async (cursor, signal) => {
    const page = await originalPosts(cursor, signal);
    return {
      ...page,
      items: page.items.map((post) =>
        post.id === 11
          ? {
              ...post,
              isPrivate: true,
              sharedBy: [
                {
                  id: 5,
                  accessHash: 'fixture-user-5',
                  nickname: 'Nina',
                  description: '',
                  interests: [],
                  isFrozen: true,
                },
              ],
            }
          : post,
      ),
    };
  });
  localStorage.setItem(
    'friendly.session.v2',
    JSON.stringify({ id: 1, accessHash: 'fixture-hash' }),
  );
  vi.spyOn(gatewayModule, 'createFriendlyGateway').mockReturnValue(fixture.gateway);
  renderApp(<App />);

  await screen.findByText(/What are you reading this autumn/i);
  const privatePost = screen.getByText(/What are you reading this autumn/i).closest('article')!;
  expect(within(privatePost).queryByRole('button', { name: /share/i })).toBeNull();
  const sharedBy = privatePost.querySelector('.post-shared-by')!;
  expect(sharedBy).toBeTruthy();
  expect(sharedBy.querySelector('.avatar-frozen')).toBeTruthy();
  expect(sharedBy.querySelector('svg.lucide-snowflake')).toBeTruthy();
});

it('renders a snowflake indicator instead of photo or initial for frozen accounts', () => {
  const client = new QueryClient();
  const gateway = {
    fileUrl: () => 'https://api.example.test/files/download/1/hash',
  } as unknown as FriendlyGateway;
  const { container } = render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <RuntimeContext.Provider
          value={{
            gateway,
            userId: 1,
            enablePush: async () => {},
            disablePush: async () => {},
            logout: async () => {},
          }}
        >
          <TooltipProvider>
            <Avatar name="Nina" file={{ id: 1, accessHash: 'hash' }} frozen />
          </TooltipProvider>
        </RuntimeContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(container.querySelector('.avatar-frozen')).toBeTruthy();
  expect(container.querySelector('svg.lucide-snowflake')).toBeTruthy();
  expect(container.querySelector('img')).toBeNull();
  expect(container.querySelector('[title="Inactive for over 30 days"]')).toBeTruthy();
});
