// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Timestamp } from './timestamp';

const instant = '2026-12-10T12:05:30Z';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('updates on minute and hour boundaries, retaining the exact date after one day', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(instant));
  const { unmount } = render(<Timestamp instant={instant} />);
  const time = screen.getByText('Just now');
  expect(time.getAttribute('datetime')).toBe(instant);
  expect(time.title).toContain('2026');
  act(() => vi.advanceTimersByTime(59_999));
  expect(time.textContent).toBe('Just now');
  act(() => vi.advanceTimersByTime(1));
  expect(time.textContent).toBe('1 min ago');
  act(() => vi.advanceTimersByTime(59 * 60_000));
  expect(time.textContent).toBe('1 hr ago');
  act(() => vi.advanceTimersByTime(23 * 3_600_000));
  expect(time.textContent).toContain('Dec');
  expect(vi.getTimerCount()).toBe(0);
  unmount();
});

it('starts at the right age and stops its timer on navigation', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(Date.parse(instant) + 115_000));
  const { unmount } = render(<Timestamp instant={instant} />);
  const time = screen.getByText('1 min ago');
  act(() => vi.advanceTimersByTime(5000));
  expect(time.textContent).toBe('2 min ago');
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});

it('includes the year on older posts and never displays negative elapsed time', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2027-01-02T09:00:00Z'));
  render(<Timestamp instant={instant} />);
  render(<Timestamp instant="2027-01-02T09:00:17Z" />);
  expect(screen.getByText(/2026/)).toBeTruthy();
  expect(screen.getByText('Just now')).toBeTruthy();
});
