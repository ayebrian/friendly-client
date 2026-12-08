import type { FileDescriptor, Person } from '../domain/models';

export const postPath = (post: FileDescriptor) =>
  `/post/${post.id}/${encodeURIComponent(post.accessHash)}`;
export const personPath = (person: Person) =>
  `/people/${person.id}/${encodeURIComponent(person.accessHash ?? '')}`;

export function safeExternalLink(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}

/** A friend token as the Friendly backend issues it: 16 characters of a URL-safe alphabet. */
const friendToken = /^[A-Za-z0-9_~.-]{16}$/;

/** Host of the invitation links every Friendly app shares and understands. */
export const INVITE_HOST = 'invite.getfriend.ly';

export interface Invitation {
  token: string;
  /** Present only in links of older versions of this client (`add/<userId>/<token>`). */
  userId?: number;
}

/**
 * Reads an invitation from a link or reference: `https://invite.getfriend.ly/<token>` of the
 * official apps, `getfriend.ly/#/invite/<token>` it redirects to, `friendly://add/<token>`,
 * this client's `/invite#?reference=add/<token>` and `/redirect/add/<token>`, and the older
 * `add/<userId>/<token>` form. The backend accepts a friend by the token alone.
 */
export function parseInvitation(value: string): Invitation | null {
  try {
    let reference = value.trim();
    if (/^friendly:\/\//i.test(reference)) {
      const url = new URL(reference);
      if (url.host.toLowerCase() !== 'add') return null;
      reference = `add${url.pathname}`;
    } else if (/^https?:\/\//i.test(reference)) {
      const url = new URL(reference);
      const appInvite = /^#\/invite\/([^/?#]+)$/.exec(url.hash);
      if (url.hostname.toLowerCase() === INVITE_HOST) reference = url.pathname.slice(1);
      else if (appInvite) reference = appInvite[1];
      else if (url.pathname.startsWith('/redirect/')) reference = url.pathname.slice(10);
      else {
        const param = new URLSearchParams(url.hash.replace(/^#\??/, '')).get('reference');
        if (param === null) return null;
        reference = param;
      }
      reference = decodeURIComponent(reference);
    }
    const legacy = /^add\/(\d+)\/([^/\s]+)$/.exec(reference);
    if (legacy) {
      const userId = Number(legacy[1]);
      return Number.isSafeInteger(userId) && userId > 0 ? { userId, token: legacy[2] } : null;
    }
    const token = reference.replace(/^add\//, '');
    return friendToken.test(token) ? { token } : null;
  } catch {
    return null;
  }
}

/** Invitation capabilities stay in the fragment through sign-in and reloads. */
export function invitationReference(location: { pathname: string; hash: string }): string | null {
  if (location.pathname.startsWith('/redirect/')) {
    try {
      return decodeURIComponent(location.pathname.slice('/redirect/'.length));
    } catch {
      return '';
    }
  }
  return new URLSearchParams(location.hash.replace(/^#\??/, '')).get('reference');
}

/** The link to share: every Friendly app, including this client, accepts it. */
export function invitationUrl(token: string): string {
  return `https://${INVITE_HOST}/${encodeURIComponent(token)}`;
}

/** Fragment that keeps an invitation in this client's URL through sign-in and reloads. */
export function invitationHash(invitation: Invitation): string {
  const reference = invitation.userId
    ? `add/${invitation.userId}/${invitation.token}`
    : `add/${invitation.token}`;
  return `#?reference=${encodeURIComponent(reference)}`;
}

export function signInDestination(
  location: { pathname: string; hash: string; state?: unknown },
  fallback = '/community',
): string {
  if (invitationReference(location) !== null) return `/invite${location.hash}`;
  const destination = (location.state as { returnTo?: unknown } | null)?.returnTo;
  if (
    typeof destination === 'string' &&
    /^\/(?:invite|redirect|community|activity|profile|people|friends|post|compose|settings)(?:[\/#?]|$)/.test(
      destination,
    )
  )
    return destination;
  if (
    /^\/(?:community|activity|profile|people|friends|post|compose|settings)(?:\/|$)/.test(
      location.pathname,
    )
  ) {
    return location.pathname + location.hash;
  }
  return fallback;
}
