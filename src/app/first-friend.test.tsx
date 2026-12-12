// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as gatewayModule from '../infrastructure/friendly-gateway';
import { renderApp } from './render-app.test-utils';
import { createFixtureGateway } from './fixture-gateway.test-utils';
import { App } from './App';
import { invitationUrl } from '../shared/links';
import type { Person, Post } from '../domain/models';

afterEach(() => {
  cleanup();
  localStorage.clear();
  history.replaceState(null, '', '/');
});

const friend: Person = {
  id: 2,
  accessHash: 'fixture-user-2',
  nickname: 'Marina',
  description: 'Long walks and architecture.',
  interests: ['Walking'],
  friendship: 'friends',
};

/** An account with no friends: its feed stays empty until an invitation is accepted. */
function renderWithoutFriends(path: string) {
  const { gateway } = createFixtureGateway();
  let friends: Person[] = [];
  const friendPost: Post = {
    id: 900,
    accessHash: 'post-900',
    owner: friend,
    text: 'Hello from Marina',
    instant: '2026-12-12T10:00:00Z',
  };
  vi.spyOn(gateway, 'friends').mockImplementation(async () => structuredClone(friends));
  vi.spyOn(gateway, 'discover').mockResolvedValue([]);
  vi.spyOn(gateway, 'posts').mockImplementation(async () => ({
    items: friends.length ? [structuredClone(friendPost)] : [],
    nextCursor: null,
  }));
  const accept = vi.spyOn(gateway, 'acceptInvitation').mockImplementation(async (token) => {
    if (token !== 'abcdefghijklmnop') return 'FriendTokenExpired';
    friends = [friend];
    return 'Success';
  });
  localStorage.setItem(
    'friendly.session.v2',
    JSON.stringify({ id: 1, accessHash: 'fixture-hash' }),
  );
  vi.spyOn(gatewayModule, 'createFriendlyGateway').mockReturnValue(gateway);
  history.replaceState(null, '', path);
  renderApp(<App />);
  return { accept };
}

describe('the way in for an account without friends', () => {
  it('offers the invitation on the empty home feed and shows friends’ posts once accepted', async () => {
    const { accept } = renderWithoutFriends('/community');
    const user = userEvent.setup();
    const card = await screen.findByRole('region', { name: 'Have an invitation?' });
    expect(screen.queryByText('It is quiet here')).toBeNull();
    await user.type(
      within(card).getByLabelText('Your friend’s link'),
      invitationUrl('abcdefghijklmnop'),
    );
    await user.click(within(card).getByRole('button', { name: 'Accept invitation' }));
    expect(accept).toHaveBeenCalledWith('abcdefghijklmnop', expect.anything());
    expect(await screen.findByText('Hello from Marina')).toBeTruthy();
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Have an invitation?' })).toBeNull(),
    );
  });

  it('keeps the card and explains an expired invitation', async () => {
    renderWithoutFriends('/community');
    const user = userEvent.setup();
    const card = await screen.findByRole('region', { name: 'Have an invitation?' });
    await user.type(
      within(card).getByLabelText('Your friend’s link'),
      invitationUrl('ponmlkjihgfedcba'),
    );
    await user.click(within(card).getByRole('button', { name: 'Accept invitation' }));
    expect(await within(card).findByText(/This invitation has expired/)).toBeTruthy();
  });

  it.each(['/people', '/friends'])('offers the invitation on %s', async (path) => {
    renderWithoutFriends(path);
    const card = await screen.findByRole('region', { name: 'Have an invitation?' });
    expect(within(card).getByRole('link', { name: 'Invite a friend' }).getAttribute('href')).toBe(
      '/invite',
    );
    expect(screen.queryByText('You are all caught up')).toBeNull();
  });

  it('stays out of the way once the account has friends', async () => {
    const fixture = createFixtureGateway();
    localStorage.setItem(
      'friendly.session.v2',
      JSON.stringify({ id: 1, accessHash: 'fixture-hash' }),
    );
    vi.spyOn(gatewayModule, 'createFriendlyGateway').mockReturnValue(fixture.gateway);
    history.replaceState(null, '', '/community');
    renderApp(<App />);
    await screen.findByRole('heading', { name: 'Home' });
    await waitFor(() => expect(screen.queryAllByRole('article').length).toBeGreaterThan(0));
    expect(screen.queryByRole('region', { name: 'Have an invitation?' })).toBeNull();
  });
});
