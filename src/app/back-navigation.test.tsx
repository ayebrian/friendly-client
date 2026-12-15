// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp as render, apiPath } from './render-app.test-utils';
import { App } from './App';

const post = (id: number, text: string) => ({
  id,
  accessHash: `hash-${id}`,
  text,
  owner: { id: 2, nickname: 'Author', description: '', interests: [] },
  instant: '2026-10-01T12:00:00Z',
});
const json = (data: unknown) => new Response(JSON.stringify(data));

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

function start(path: string) {
  localStorage.setItem('friendly.session.v2', JSON.stringify({ id: 1, accessHash: 'test-hash' }));
  history.replaceState(null, '', path);
  const fetcher = vi.fn<typeof fetch>(async (url) => {
    const api = apiPath(url);
    if (api === '/activity/list') return json({ data: [], nextId: null });
    if (api.startsWith('/community/list'))
      return json({ data: [post(10, 'A post far down the feed.')], nextId: null });
    if (api === '/community/10/hash-10/read') return new Response(null);
    if (api === '/community/2/10/hash-10')
      return json({
        post: post(10, 'A post far down the feed.'),
        upstream: [],
        replies: { data: [], nextId: null },
      });
    throw new Error(`Unexpected endpoint: ${api}`);
  });
  vi.stubGlobal('fetch', fetcher);
  render(<App />);
}

describe('back from a thread', () => {
  it('returns through history to the feed at the position the user left', async () => {
    const user = userEvent.setup();
    start('/community');
    await screen.findByText('A post far down the feed.');
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 840 });
    await user.click(screen.getByRole('link', { name: "Open Author's post in a thread" }));
    await waitFor(() => expect(location.pathname).toBe('/post/10/hash-10'));
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    await user.click(await screen.findByRole('link', { name: 'Back' }));
    await waitFor(() => expect(location.pathname).toBe('/community'));
    // A history step back, not a new entry: the feed's scroll position is restored.
    expect((history.state as { idx: number }).idx).toBe(0);
    await waitFor(() => expect(window.scrollTo).toHaveBeenLastCalledWith(0, 840));
  });

  it('links to the feed when the thread was opened directly', async () => {
    start('/post/10/hash-10');
    const back = await screen.findByRole('link', { name: 'Back to feed' });
    expect(back.getAttribute('href')).toBe('/community');
  });
});
