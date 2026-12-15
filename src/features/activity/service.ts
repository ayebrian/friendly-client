import type { FriendlyGateway } from '../../domain/gateway';
import type { ActivityEvent, ActivitySnapshot, Person, Post } from '../../domain/models';
import { ApiError } from '../../shared/errors';
import { personPath, postPath } from '../../shared/links';

/** No count endpoint exists: count is exact only after exhausting pagination. */
export async function loadActivity(
  gateway: Pick<FriendlyGateway, 'activityPage'>,
  signal?: AbortSignal,
  pageLimit = 20,
): Promise<ActivitySnapshot> {
  const events = new Map<number, ActivityEvent>();
  const cursors = new Set<string>();
  let cursor: string | null = null;
  for (let page = 0; page < pageLimit; page++) {
    signal?.throwIfAborted();
    const result = await gateway.activityPage(cursor, signal);
    for (const event of result.items) if (!events.has(event.id)) events.set(event.id, event);
    cursor = result.nextCursor;
    if (cursor === null) return { items: [...events.values()], complete: true };
    if (cursors.has(cursor))
      throw new ApiError(502, 'Could not load history: Friendly returned the same page twice.');
    cursors.add(cursor);
  }
  return { items: [...events.values()], complete: false };
}

/**
 * The one new reply behind an indirectReplies event. Friendly points `commonDenominator` at the
 * reply itself when a single reply is unread; an ancestor of several unread replies still has
 * unread descendants, and a thread that was read points back at its root.
 */
export function singleNewReply(
  event: Extract<ActivityEvent, { kind: 'indirectReplies' }>,
): Post | undefined {
  const reply = event.commonDenominator;
  return reply.id !== event.post.id && reply.newUnreadId === null && !reply.deleted
    ? reply
    : undefined;
}

const nickname = (person: Person) => person.nickname || 'Member';

/** Title, post preview and destination of an event for in-app announcements. */
export function activitySummary(event: ActivityEvent): {
  title: string;
  post?: Post;
  description?: string;
  to: string;
} {
  switch (event.kind) {
    case 'reply':
      return {
        title: `${nickname(event.post.owner)} replied to your post`,
        post: event.post,
        to: postPath(event.post),
      };
    case 'indirectReplies': {
      const reply = singleNewReply(event);
      const thread = `a thread by ${nickname(event.post.owner)}`;
      return reply
        ? {
            title: `${nickname(reply.owner)} replied in ${thread}`,
            post: reply,
            to: postPath(reply),
          }
        : { title: `New replies in ${thread}`, to: postPath(event.commonDenominator) };
    }
    case 'mention':
      return {
        title: `${nickname(event.post.owner)} mentioned you`,
        post: event.post,
        to: postPath(event.post),
      };
    case 'friendRequest':
      return {
        title: event.isMutual ? 'New friend' : 'Friend request',
        description: event.isMutual
          ? `${event.from.nickname} accepted your request`
          : `${event.from.nickname} wants to be friends`,
        to: event.from.accessHash ? personPath(event.from) : '/activity',
      };
    case 'unknown':
      return { title: 'New activity', to: '/activity' };
  }
}

export function unreadCount(snapshot?: ActivitySnapshot) {
  return snapshot?.items.filter((item) => !item.isRead).length ?? 0;
}

export function countLabel(snapshot?: ActivitySnapshot) {
  const count = unreadCount(snapshot);
  if (!snapshot) return '';
  return snapshot.complete ? (count > 99 ? '99+' : String(count)) : `${Math.min(count, 99)}+`;
}

export async function markRead(
  gateway: Pick<FriendlyGateway, 'readActivity'>,
  ids: number[],
  signal?: AbortSignal,
) {
  const failed: number[] = [];
  for (const id of ids) {
    signal?.throwIfAborted();
    try {
      await gateway.readActivity(id, signal);
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof ApiError && error.status === 401) throw error;
      failed.push(id);
    }
  }
  if (failed.length) throw new ReadError(failed);
}

export class ReadError extends Error {
  constructor(public readonly failedIds: number[]) {
    super(
      'Some notifications could not be marked as read. Their status has been restored. Please try again.',
    );
  }
}
