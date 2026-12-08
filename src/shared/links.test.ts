import { describe, expect, it } from 'vitest';
import { invitationHash, invitationUrl, parseInvitation } from './links';

const token = 'Ab_cd-EF01234567';

describe('invitation links', () => {
  it('shares the link format of the official Friendly apps', () => {
    expect(invitationUrl(token)).toBe(`https://invite.getfriend.ly/${token}`);
  });

  it.each([
    `https://invite.getfriend.ly/${token}`,
    ` https://invite.getfriend.ly/${token} `,
    `https://getfriend.ly/#/invite/${token}`,
    `friendly://add/${token}`,
    `https://web.getfriend.ly/redirect/add%2F${token}`,
    `https://friendly.hausmer.com/invite#?reference=add%2F${token}`,
    `https://friendly.hausmer.com/redirect/add/${token}`,
    `add/${token}`,
    token,
  ])('reads %s', (link) => {
    expect(parseInvitation(link)).toEqual({ token });
  });

  it('keeps reading links of older versions of this client', () => {
    expect(
      parseInvitation('https://friendly.hausmer.com/invite#?reference=add%2F2%2Fold-token'),
    ).toEqual({ userId: 2, token: 'old-token' });
  });

  it.each([
    'broken',
    'https://example.com/somewhere-else',
    'https://invite.getfriend.ly/short',
    `https://invite.getfriend.ly/${token}/extra`,
    `friendly://remove/${token}`,
    'add/0/token',
  ])('rejects %s', (link) => {
    expect(parseInvitation(link)).toBeNull();
  });

  it('round-trips an invitation through the sign-in fragment', () => {
    const hash = invitationHash({ token });
    expect(parseInvitation(`https://friendly.hausmer.com/invite${hash}`)).toEqual({ token });
  });
});
