// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { apiPath, renderApp } from './render-app.test-utils';
import { App } from './App';
import { Markdown, MarkdownExcerpt } from '../shared/markdown';
import { richEntityIds, richTextExcerpt } from '../shared/rich-text';
import type { RichEntities } from '../domain/models';

const instant = '2026-11-28T12:00:00Z';
const user = { id: 1, accessHash: 'self', nickname: 'Author', description: '', interests: [] };
const mention = {
  id: 2,
  accessHash: 'friend/hash',
  nickname: 'Friend <script>alert(1)</script>',
  description: '',
  interests: [],
};
const entities: RichEntities = { '0': { type: 'mention', user: mention } };
const markdown = 'Hello **world** ![](friendly://entity?id=0)';
const json = (body: unknown) => new Response(JSON.stringify(body));

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

describe('Rich Text rendering and app workflows', () => {
  it.each([
    '![](friendly://entity?id=0)',
    '<friendly-entity id="0"></friendly-entity>',
    '<friendly.entity id="0"></friendly.entity>',
  ])(
    'renders %s as a safe profile link and keeps quoted references free of nested links',
    (reference) => {
      const full = renderApp(<Markdown text={`Hello ${reference}`} entities={entities} />);
      const link = screen.getByRole('link', { name: `@${mention.nickname}` });
      expect(link.getAttribute('href')).toBe('/people/2/friend%2Fhash');
      expect(document.querySelector('script')).toBeNull();
      expect(document.querySelector('img')).toBeNull();
      expect(richTextExcerpt(`Hello ${reference}`, entities)).toBe(`Hello @${mention.nickname}`);
      expect([...richEntityIds(reference)]).toEqual(['0']);
      full.unmount();
      renderApp(<MarkdownExcerpt text={reference} entities={entities} />);
      expect(screen.getByText(`@${mention.nickname}`)).toBeTruthy();
      expect(document.querySelector('a')).toBeNull();
    },
  );

  it('keeps reference examples in code literal and gives unavailable mentions a visible fallback', () => {
    const text =
      '`![](friendly://entity?id=0)`\n\n```html\n<friendly-entity id="0"></friendly-entity>\n```\n\n![](friendly://entity?id=9)';
    renderApp(<Markdown text={text} entities={entities} />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(document.querySelectorAll('code')).toHaveLength(2);
    expect(screen.getByText('[Mention unavailable]')).toBeTruthy();
    expect([...richEntityIds(text)]).toEqual(['9']);
  });

  it('shows rich feed and activity, previews mentions, and retains the edit draft after a rejected save', async () => {
    localStorage.setItem('friendly.session.v2', JSON.stringify({ id: 1, accessHash: 'self' }));
    history.replaceState(null, '', '/activity');
    let rich = { markdown, entities };
    let fail = true;
    const post = () => ({
      type: 'plain',
      id: 10,
      accessHash: 'post-hash',
      instant,
      owner: user,
      rich,
    });
    const fetcher = vi.fn<typeof fetch>(async (url, options) => {
      switch (apiPath(url)) {
        case '/api':
          throw new Error('Unexpected root');
        case '/activity/list':
          return json({
            data: [{ type: 'new_reply', id: 1, instant, isRead: true, post: post() }],
            nextId: null,
          });
        case '/community/list':
          return json({ data: [post()], nextId: null });
        case '/feed/queue':
          return json({ entries: [] });
        case '/community/10/post-hash/read':
          return new Response(null, { status: 200 });
        case '/community/2/10/post-hash':
          return json({ post: post(), replies: { data: [], nextId: null }, upstream: [] });
        case '/community/10/edit': {
          if (fail) {
            fail = false;
            return new Response(null, { status: 409 });
          }
          const body = JSON.parse(String(options?.body));
          expect(body.rich.value.entities).toEqual({ '0': { type: 'mention', userId: 2 } });
          rich = { ...rich, markdown: body.rich.value.markdown };
          return new Response(null, { status: 204 });
        }
        default:
          throw new Error(apiPath(url));
      }
    });
    vi.stubGlobal('fetch', fetcher);
    const actions = userEvent.setup();
    renderApp(<App />);
    await screen.findByText('replied to your post');
    expect([...document.querySelectorAll('.event-text')].map((node) => node.textContent)).toContain(
      `Hello world @${mention.nickname}`,
    );
    // A mention inside a preview is text, not a second link in the notification row.
    expect(document.querySelector('.event-text a')).toBeNull();
    expect(screen.queryByText('This activity is not supported by the app yet.')).toBeNull();
    await actions.click(screen.getByRole('link', { name: 'Home' }));
    await screen.findByRole('link', { name: `@${mention.nickname}` });
    await actions.click(screen.getByRole('link', { name: "Open Author's post in a thread" }));
    await actions.click(await screen.findByRole('button', { name: 'Post options' }));
    await actions.click(screen.getByRole('menuitem', { name: 'Edit' }));
    const editor = await screen.findByRole('textbox', { name: 'Edit post' });
    editor.textContent = `Edited ${markdown}`;
    fireEvent.input(editor);
    await actions.click(screen.getByRole('button', { name: 'Preview' }));
    expect(document.querySelector('.composer-preview')?.textContent).toContain(
      `@${mention.nickname}`,
    );
    await actions.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText(
      'A mention in this post is no longer available. Update the post and try again.',
    );
    await actions.click(screen.getByRole('button', { name: 'Editor' }));
    expect(screen.getByRole('textbox', { name: 'Edit post' }).textContent).toBe(
      `Edited ${markdown}`,
    );
    await actions.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Edit post' })).toBeNull());
    expect(document.querySelector('.main-post .markdown')?.textContent).toContain(
      `Edited Hello world @${mention.nickname}`,
    );
  });
});
