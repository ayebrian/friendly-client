// @vitest-environment jsdom
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { apiPath, renderApp } from './render-app.test-utils';

const owner = { id: 2, accessHash: 'friend', nickname: 'Vera', friendship: 'friends' };
const instant = new Date(Date.now() - 70_000).toISOString();
const post = (id: number, text: string) => ({ id, accessHash: `hash-${id}`, owner, text, instant });
const readPath = '/community/10/hash-10/read';
const reply = post(12, 'Meet at the bridge');
const more = post(13, 'A change of plan');

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  history.replaceState(null, '', '/');
  Reflect.deleteProperty(navigator, 'serviceWorker');
  vi.unstubAllGlobals();
});

function open({
  path = '/community',
  paged = false,
  fail = false,
  pending = false,
  missing = false,
  quiet = false,
} = {}) {
  localStorage.setItem('friendly.session.v2', JSON.stringify({ id: 1, accessHash: 'self' }));
  history.replaceState(null, '', path);
  const reads: string[] = [];
  let signal: AbortSignal | undefined;
  let unread: number | null = paged ? more.id : reply.id;
  const indirect = path === '/activity';
  const root = () => ({
    ...post(10, 'A weekend walk'),
    newUnreadId: quiet ? null : unread,
    replyPreviews: paged ? [] : [owner],
  });
  const fetcher = vi.fn<typeof fetch>(async (url, options) => {
    const api = apiPath(url);
    switch (api) {
      case '/users/details2':
        return Response.json({ user: { id: 1, nickname: 'Alex' } });
      case '/network/details':
        return Response.json({ friends: [owner] });
      case '/feed/queue':
        return Response.json({ entries: [] });
      case '/activity/list':
        return Response.json({
          data: quiet
            ? []
            : indirect
              ? [
                  {
                    id: 54,
                    type: 'indirect_replies',
                    post: root(),
                    commonDenominator: root(),
                    instant,
                    isRead: true,
                  },
                ]
              : [{ id: 54, type: 'new_reply', post: reply, instant, isRead: unread === null }],
          nextId: null,
        });
      case '/community/list':
        return Response.json({
          data: [root(), { ...post(20, 'Read already'), newUnreadId: null }, post(30, 'Old post')],
          nextId: null,
        });
      case '/community/2/10/hash-10':
        if (missing) return new Response(null, { status: 404 });
        return Response.json({
          post: root(),
          replies: {
            data: [{ type: 'thread', thread: [post(11, 'First reply'), reply] }],
            nextId: paged ? 'next' : null,
          },
        });
      case '/community/10/hash-10/replies2/next':
        return Response.json({ data: [{ type: 'single', post: more }], nextId: null });
      case readPath:
      case '/community/13/hash-13/read':
        reads.push(api);
        signal = options?.signal ?? undefined;
        if (pending)
          return new Promise<Response>((_, reject) => {
            signal?.addEventListener('abort', () => reject(signal?.reason), { once: true });
          });
        if (fail && reads.length === 1) return new Response(null, { status: 503 });
        if (!paged || api !== readPath) unread = null;
        return new Response(null);
      default:
        throw new Error(`Unexpected endpoint: ${api}`);
    }
  });
  vi.stubGlobal('fetch', fetcher);
  const view = renderApp(<App />);
  return {
    reads,
    fetcher,
    user: userEvent.setup(),
    view,
    signal: () => signal,
    arrive: () => {
      quiet = false;
    },
  };
}

describe('unread conversations', () => {
  it('updates the visible feed on a new reply without opening or reading the thread', async () => {
    const worker = new EventTarget();
    Object.defineProperty(navigator, 'serviceWorker', { value: worker, configurable: true });
    const { arrive, reads } = open({ quiet: true });
    await screen.findByText('A weekend walk');
    expect(screen.queryByRole('img', { name: 'New replies' })).toBeNull();
    arrive();
    act(() =>
      worker.dispatchEvent(new MessageEvent('message', { data: { type: 'friendly:refresh' } })),
    );
    await screen.findByRole('img', { name: 'New replies' });
    expect(reads).toEqual([]);
  });

  it('opens the unread reply from a grouped notification and shows relative event time', async () => {
    const { user, reads } = open({ path: '/activity' });
    const link = await screen.findByRole('link', { name: 'Open replies' });
    expect(screen.getByText('1 min ago').tagName).toBe('TIME');
    await user.click(link);
    await waitFor(() => expect(document.activeElement?.id).toBe('post-12'));
    await waitFor(() => expect(reads).toEqual([readPath]));
  });

  it('jumps to the latest unread reply only on entry, reads once and syncs activity and the feed', async () => {
    const { user, reads, fetcher } = open();
    const card = (await screen.findByText('A weekend walk')).closest('article')!;
    expect(screen.getAllByRole('img', { name: 'New replies' })).toHaveLength(1);
    expect(within(card).getByText('1 min ago')).toBeTruthy();
    expect(reads).toEqual([]);
    await waitFor(() => expect(document.title).toBe('(1) Friendly'));
    await user.click(within(card).getByRole('link', { name: /in a thread/ }));
    await screen.findByText(reply.text);
    await waitFor(() => expect(document.activeElement?.id).toBe('post-12'));
    expect(document.getElementById('post-12')?.dataset.latestUnread).toBe('true');
    await waitFor(() => expect(document.title).toBe('Friendly'));
    expect(reads).toEqual([readPath]);
    const options = fetcher.mock.calls.find(([url]) => apiPath(url) === readPath)![1]!;
    expect(options.method).toBe('POST');
    expect(new Headers(options.headers).get('X-User-Id')).toBe('1');
    await user.click(screen.getByRole('link', { name: 'Back' }));
    await screen.findByText('Read already');
    await waitFor(() => expect(screen.queryByRole('img', { name: 'New replies' })).toBeNull());
    expect(fetcher.mock.calls.some(([url]) => apiPath(url).startsWith('/activity/read'))).toBe(
      false,
    );
  });

  it('keeps the dot until an unread reply on a later page is loaded', async () => {
    const { user, reads } = open({ paged: true });
    const card = (await screen.findByText('A weekend walk')).closest('article')!;
    expect(within(card).getByRole('img', { name: 'New replies' })).toBeTruthy();
    await user.click(within(card).getByRole('link', { name: /in a thread/ }));
    await waitFor(() => expect(reads).toEqual([readPath]));
    expect(screen.queryByText(more.text)).toBeNull();
    expect(screen.getByRole('img', { name: 'New replies' })).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'More replies' }).hasAttribute('disabled')).toBe(
        false,
      ),
    );
    await user.click(screen.getByRole('button', { name: 'More replies' }));
    await screen.findByText(more.text);
    await waitFor(() => expect(document.activeElement?.id).toBe('post-13'));
    await waitFor(() => expect(screen.queryByRole('img', { name: 'New replies' })).toBeNull());
    expect(reads).toEqual([readPath, '/community/13/hash-13/read']);
  });

  it('does not read in a background tab or move focus away from the reply editor', async () => {
    const visible = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    const { user, reads } = open();
    const card = (await screen.findByText('A weekend walk')).closest('article')!;
    await user.click(within(card).getByRole('link', { name: 'Reply' }));
    const editor = await screen.findByRole('textbox', { name: 'Reply to Vera' });
    await waitFor(() => expect(document.activeElement).toBe(editor));
    expect(reads).toEqual([]);
    visible.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(reads).toEqual([readPath]));
    expect(document.activeElement).toBe(editor);
  });

  it('preserves unread state on failure until an explicit retry succeeds', async () => {
    const { user, reads } = open({ path: '/post/10/hash-10', fail: true });
    await screen.findByText('Could not sync your read status.');
    expect(document.title).toBe('(1) Friendly');
    expect(reads).toEqual([readPath]);
    expect(screen.getByRole('img', { name: 'New replies' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(document.title).toBe('Friendly'));
    expect(reads).toEqual([readPath, readPath]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('does not mark a failed thread load and cancels in-flight reads on session loss', async () => {
    const failed = open({ path: '/post/10/hash-10', missing: true });
    await screen.findByText('This item could not be found.');
    expect(failed.reads).toEqual([]);
    failed.view.unmount();
    const active = open({ path: '/post/10/hash-10', pending: true });
    await waitFor(() => expect(active.reads).toEqual([readPath]));
    const key = 'friendly.session.v2';
    localStorage.removeItem(key);
    act(() =>
      window.dispatchEvent(new StorageEvent('storage', { key, storageArea: localStorage })),
    );
    await waitFor(() => expect(active.signal()?.aborted).toBe(true));
    expect(screen.queryByText('Could not sync your read status.')).toBeNull();
  });
});
