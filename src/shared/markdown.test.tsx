// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { Markdown, MarkdownExcerpt } from './markdown';
import { RuntimeContext } from './runtime';
import type { FriendlyGateway } from '../domain/gateway';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('marks links that leave Friendly with an arrow and keeps profile links plain', () => {
  render(
    <MemoryRouter>
      <Markdown text="Read [the notes](https://example.com/notes) or ask [Alex](/people/2/hash)." />
    </MemoryRouter>,
  );
  const external = screen.getByRole('link', { name: 'the notes' });
  expect(external.className).toBe('link-out');
  expect(external.getAttribute('target')).toBe('_blank');
  expect(external.querySelector('svg.link-out-icon')?.getAttribute('aria-hidden')).toBe('true');
  const profile = screen.getByRole('link', { name: 'Alex' });
  expect(profile.className).toBe('');
  expect(profile.querySelector('svg')).toBeNull();
});

it('renders a standalone YouTube link as a privacy-gated preview and loads iframe only on play', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
  const onCardClick = vi.fn();
  const { container } = render(
    <MemoryRouter>
      <div onClick={onCardClick}>
        <Markdown text="https://www.youtube.com/watch?v=dQw4w9WgXcQ&si=test" />
      </div>
    </MemoryRouter>,
  );
  expect(container.querySelector('iframe')).toBeNull();
  expect(container.querySelector('img')).toBeNull();
  expect(screen.getByText('YouTube video')).toBeTruthy();

  const openLink = screen.getByRole('link', { name: 'Open on YouTube' });
  expect(openLink.getAttribute('href')).toBe('https://youtu.be/dQw4w9WgXcQ');
  fireEvent.click(openLink);
  expect(onCardClick).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Copy YouTube link' }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith('https://youtu.be/dQw4w9WgXcQ'));
  expect(onCardClick).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Play YouTube video' }));
  expect(onCardClick).not.toHaveBeenCalled();
  const iframe = container.querySelector('iframe');
  expect(iframe?.getAttribute('src')).toBe(
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1',
  );
});

it('proxies YouTube preview thumbnails when an image proxy is configured', () => {
  const runtime = {
    gateway: {} as FriendlyGateway,
    userId: 1,
    imageProxyUrl: 'https://img.example.test/image',
    enablePush: async () => {},
    disablePush: async () => {},
    logout: async () => {},
  };
  const { container } = render(
    <MemoryRouter>
      <RuntimeContext.Provider value={runtime}>
        <Markdown text="https://youtu.be/dQw4w9WgXcQ" />
      </RuntimeContext.Provider>
    </MemoryRouter>,
  );
  const img = container.querySelector('img');
  expect(img?.getAttribute('src')).toContain('https://img.example.test/image?url=');
  expect(img?.getAttribute('src')).toContain(
    encodeURIComponent('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg'),
  );
  expect(img?.getAttribute('crossorigin')).toBe('anonymous');
});

it('keeps inline YouTube links, excerpts, and raw iframes safe', () => {
  const { container } = render(
    <MemoryRouter>
      <Markdown
        text={
          'Watch https://youtu.be/dQw4w9WgXcQ today\n\n<iframe src="https://evil.example"></iframe>\n\n<div data-youtube-id="dQw4w9WgXcQ"></div>'
        }
      />
      <MarkdownExcerpt text="https://youtu.be/dQw4w9WgXcQ" />
    </MemoryRouter>,
  );
  expect(container.querySelector('iframe')).toBeNull();
  expect(container.querySelector('.youtube-embed')).toBeNull();
  expect(screen.getByRole('link', { name: 'https://youtu.be/dQw4w9WgXcQ' })).toBeTruthy();
});

it('stops click propagation from details tags inside markdown', () => {
  const onCardClick = vi.fn();
  render(
    <MemoryRouter>
      <div onClick={onCardClick}>
        <Markdown text="<details><summary>Spoiler</summary>Hidden text</details>" />
      </div>
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByText('Spoiler'));
  expect(onCardClick).not.toHaveBeenCalled();
});
