// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { Markdown } from './markdown';

afterEach(cleanup);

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
