// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp as render, apiPath } from './render-app.test-utils';
import { App } from './App';

const author = { id: 2, nickname: 'Same author', description: '', interests: [] };
const post = (id: number, text: string) => ({
  id,
  accessHash: `hash-${id}`,
  text,
  owner: author,
  instant: '2026-10-01T12:00:00Z',
});
const root = post(10, 'Which **meeting place** should we pick?');
const first = post(11, 'The park entrance.');
const second = post(12, 'The cafe instead?');
const last = post(13, 'Yes, the cafe!');

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function openThread({
  upstream = [] as object[],
  replies = [] as object[],
  nextId = null as string | null,
} = {}) {
  localStorage.setItem('friendly.session.v2', JSON.stringify({ id: 1, accessHash: 'test-hash' }));
  history.replaceState(null, '', '/post/10/hash-10');
  const fetcher = vi.fn<typeof fetch>(async (url) => {
    const path = apiPath(url);
    let data: unknown;
    if (path === '/activity/list') data = { data: [], nextId: null };
    else if (/^\/community\/\d+\/hash-\d+\/read$/.test(path)) return new Response(null);
    else if (path === '/community/2/10/hash-10')
      data = { post: root, upstream, replies: { data: replies, nextId } };
    else if (/^\/community\/2\/\d+\/hash-\d+$/.test(path))
      data = {
        post: [first, second, last].find((p) => `/community/2/${p.id}/${p.accessHash}` === path),
        upstream: [],
        replies: { data: [], nextId: null },
      };
    else if (path === '/community/10/hash-10/replies2/next')
      data = { data: [{ type: 'single', post: post(14, 'Another direct reply.') }], nextId: null };
    else if (path === '/community') data = { id: 20, accessHash: 'new-hash' };
    else throw new Error(`Unexpected endpoint: ${path}`);
    return new Response(JSON.stringify(data));
  });
  vi.stubGlobal('fetch', fetcher);
  render(<App />);
  return fetcher;
}

describe('reply context', () => {
  it('quotes replies to comments and omits the root post quote, including later pages', async () => {
    const user = userEvent.setup();
    openThread({ replies: [{ type: 'thread', thread: [first, second, last] }], nextId: 'next' });
    await screen.findByText('Yes, the cafe!');
    const quote = (id: number) =>
      within(document.getElementById(`post-${id}`)!).getByRole('link', { name: /Replying to/ });
    expect(document.getElementById('post-11')!.querySelector('.reply-context')).toBeNull();
    expect(quote(12).textContent).toContain('The park entrance.');
    expect(quote(13).textContent).toContain('The cafe instead?');
    expect(quote(13).getAttribute('href')).toBe('/post/12/hash-12');
    await user.click(screen.getByRole('button', { name: 'More replies' }));
    await screen.findByText('Another direct reply.');
    expect(document.getElementById('post-14')!.querySelector('.reply-context')).toBeNull();
  });

  it('opens collapsed ancestors locally, preserves a draft and sends it to the selected message', async () => {
    const user = userEvent.setup();
    const ancestor = post(9, 'An earlier question.');
    const fetcher = openThread({
      upstream: [post(8, 'The original post.'), ancestor],
      replies: [{ type: 'single', post: first }],
    });
    await screen.findByText('The park entrance.');
    // The first ancestor is the root, so its direct comment has no quote.
    expect(document.getElementById('post-9')!.querySelector('.reply-context')).toBeNull();
    // When viewing a comment's thread, its child still quotes that comment.
    expect(
      within(document.getElementById('post-11')!).getByRole('link', { name: /Replying to/ })
        .textContent,
    ).toContain('Which meeting place should we pick?');
    const ancestorCard = document.getElementById('post-9')!;
    const scroll = vi.fn();
    ancestorCard.scrollIntoView = scroll;
    const details = ancestorCard.closest('details')!;
    details.open = false;
    const originalQuote = within(document.getElementById('post-10')!).getByRole('link', {
      name: /Replying to/,
    });
    // Modified clicks retain the link destination for opening another tab.
    // Suppress only jsdom's unsupported native navigation, after React handles the event.
    let intercepted = true;
    document.addEventListener(
      'click',
      (event) => {
        intercepted = event.defaultPrevented;
        event.preventDefault();
      },
      { once: true },
    );
    fireEvent.click(originalQuote, { ctrlKey: true });
    expect(intercepted).toBe(false);
    expect(scroll).not.toHaveBeenCalled();
    await user.click(originalQuote);
    expect(details.open).toBe(true);
    expect(scroll).toHaveBeenCalledWith({ block: 'start' });
    expect(document.activeElement).toBe(ancestorCard);
    expect(location.pathname).toBe('/post/10/hash-10');

    await user.click(
      within(document.getElementById('post-11')!).getByRole('button', { name: 'Reply' }),
    );
    const editor = await screen.findByRole('textbox', { name: 'Reply to Same author' });
    const composer = document.getElementById('thread-editor')!;
    expect(document.getElementById('post-11')!.nextElementSibling).toBe(composer);
    expect(within(composer).getByRole('link', { name: /Replying to/ }).textContent).toContain(
      'The park entrance.',
    );
    await user.type(editor, 'Meet at six.');
    document.getElementById('post-11')!.scrollIntoView = vi.fn();
    await user.click(within(composer).getByRole('link', { name: /Replying to/ }));
    expect(editor.textContent).toBe('Meet at six.');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Send reply' }));
    await waitFor(() =>
      expect(
        fetcher.mock.calls.some(
          ([url, options]) => apiPath(url) === '/community' && options?.method === 'POST',
        ),
      ).toBe(true),
    );
    const options = fetcher.mock.calls.find(
      ([url, options]) => apiPath(url) === '/community' && options?.method === 'POST',
    )![1]!;
    expect(JSON.parse(String(options.body))).toMatchObject({
      rich: { markdown: 'Meet at six.', entities: {} },
      replyTo: { post: { id: 11, accessHash: 'hash-11' }, continueThread: false },
    });
  });

  it('uses one dialog for leaving a thread with a reply that could not be saved', async () => {
    const user = userEvent.setup();
    openThread({ replies: [{ type: 'single', post: first }] });
    await screen.findByText('The park entrance.');
    // A saved draft needs no prompt; the guard only protects text the browser could not keep.
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError');
    });
    await user.click(
      within(document.getElementById('post-10')!).getByRole('button', { name: 'Reply' }),
    );
    await user.type(
      await screen.findByRole('textbox', { name: 'Reply to Same author' }),
      'Half-written thought',
    );
    const confirm = vi.spyOn(window, 'confirm');
    const open = document.getElementById('post-11')!.querySelector('.post-open')!;
    fireEvent.click(open);
    const dialog = await screen.findByRole('alertdialog');
    expect(confirm).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    expect(location.pathname).toBe('/post/10/hash-10');
    expect(screen.getByRole('textbox', { name: 'Reply to Same author' }).textContent).toBe(
      'Half-written thought',
    );
    fireEvent.click(open);
    await user.click(await screen.findByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(location.pathname).toBe('/post/11/hash-11'));
    expect(screen.queryByRole('textbox', { name: 'Reply to Same author' })).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    confirm.mockRestore();
    write.mockRestore();
  });

  it.each([
    { mode: 'direct', proxyUrl: '' },
    { mode: 'proxied', proxyUrl: 'https://proxy.example.test/image' },
  ])('shows one $mode photo beside the quote', async ({ proxyUrl }) => {
    vi.stubEnv('VITE_IMAGE_PROXY_URL', proxyUrl);
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.getfriend.ly');
    const original = 'https://api.getfriend.ly/files/download/21/beach';
    const media = post(
      11,
      `![Beach](${original})\n![Second photo](https://api.getfriend.ly/files/download/22/second)\n<video src="https://example.com/video.mp4" controls></video>\n<audio src="https://example.com/audio.mp3" controls></audio>\n[Details](https://example.com)`,
    );
    const deleted = { type: 'deleted', id: 12, accessHash: 'hash-12', instant: root.instant };
    openThread({ replies: [{ type: 'thread', thread: [media, deleted, last] }] });
    await screen.findByText('Yes, the cafe!');
    const mediaQuote = within(document.getElementById('post-12')!).getByRole('link', {
      name: /Replying to/,
    });
    expect(mediaQuote.textContent).not.toContain('[Image');
    const thumbnail = () => within(mediaQuote).getByRole('img', { name: 'Beach' });
    if (proxyUrl) {
      const expected = new URL(proxyUrl);
      expected.searchParams.set('url', original);
      expected.searchParams.set('w', '160');
      expect(thumbnail().getAttribute('src')).toBe(expected.href);
      expect(thumbnail().getAttribute('crossorigin')).toBe('anonymous');
      fireEvent.error(thumbnail());
    }
    expect(thumbnail().getAttribute('src')).toBe(original);
    expect(thumbnail().closest('.reply-excerpt')).toBeNull();
    expect(within(mediaQuote).getAllByRole('img')).toHaveLength(1);
    expect(mediaQuote.textContent).toContain('[Video]');
    expect(mediaQuote.textContent).toContain('[Audio]');
    expect(mediaQuote.querySelector('a, button, audio, video')).toBeNull();
    fireEvent.error(thumbnail());
    expect(
      within(mediaQuote).getByRole('img', { name: 'Beach (preview unavailable)' }),
    ).toBeTruthy();
    const deletedQuote = within(document.getElementById('post-13')!).getByRole('link', {
      name: /Replying to a deleted post/,
    });
    expect(deletedQuote.textContent).toContain('Original message deleted');
    expect(deletedQuote.getAttribute('href')).toBe('/post/12/hash-12');
  });
});
