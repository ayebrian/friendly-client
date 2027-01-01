import { Timestamp } from '../../shared/timestamp';
import { PageHeader } from '../../shared/page-header';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowUpRight,
  AtSign,
  Bell,
  MessageCircle,
  MessagesSquare,
  RefreshCw,
  UserCheck,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import { Avatar, EmptyState, ErrorNotice, Loading } from '../../shared/feedback';
import { Button } from '../../shared/ui/button';
import { Badge } from '../../shared/ui/badge';
import { Alert, AlertDescription } from '../../shared/ui/alert';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../shared/ui/tooltip';
import { errorMessage } from '../../shared/errors';
import { useActivity } from './ActivityProvider';
import { personPath, postPath } from '../../shared/links';
import { PersonLink } from '../../shared/people';
import { PrivatePostIndicator } from '../../shared/private-post-indicator';
import type { ActivityEvent, Person, Post } from '../../domain/models';
import { PostExcerpt } from '../../shared/markdown';
import { singleNewReply } from './service';

interface EventView {
  /** Whose avatar the row shows. */
  actor?: Person;
  /** The bold start of the title: a person, or a phrase when no one person acted. */
  subject: Person | string;
  action: string;
  /** A person named after the action, such as the author of the thread. */
  target?: Person;
  /** The post the event is about, shown with its first photo. */
  post?: Post;
  /** Context that is not new, such as the thread new replies went to. */
  quote?: Post;
  text?: string;
  isPrivate?: boolean;
  link?: { to: string; label: string; unreadId?: number | null };
  /** Small sign on the avatar that tells the kind of event at a glance. */
  icon: LucideIcon;
  tone: 'reply' | 'mention' | 'friend' | 'other';
}

function eventView(item: ActivityEvent): EventView {
  switch (item.kind) {
    case 'reply':
      return {
        actor: item.post.owner,
        subject: item.post.owner,
        action: 'replied to your post',
        isPrivate: item.post.isPrivate,
        post: item.post,
        link: { to: postPath(item.post), label: 'Open reply' },
        icon: MessageCircle,
        tone: 'reply',
      };
    case 'indirectReplies': {
      const reply = singleNewReply(item);
      const isPrivate = item.post.isPrivate || item.commonDenominator.isPrivate;
      return reply
        ? {
            actor: reply.owner,
            subject: reply.owner,
            action: 'replied in a thread by',
            target: item.post.owner,
            isPrivate,
            post: reply,
            link: { to: postPath(reply), label: 'Open reply' },
            icon: MessagesSquare,
            tone: 'reply',
          }
        : {
            actor: item.post.owner,
            subject: 'New replies',
            action: 'in a thread by',
            target: item.post.owner,
            isPrivate,
            quote: item.post,
            link: {
              to: postPath(item.commonDenominator),
              label: 'Open replies',
              unreadId: item.commonDenominator.newUnreadId,
            },
            icon: MessagesSquare,
            tone: 'reply',
          };
    }
    case 'mention':
      return {
        actor: item.post.owner,
        subject: item.post.owner,
        action: 'mentioned you in a post',
        isPrivate: item.post.isPrivate,
        post: item.post,
        link: { to: postPath(item.post), label: 'Open post' },
        icon: AtSign,
        tone: 'mention',
      };
    case 'friendRequest':
      return {
        actor: item.from,
        subject: item.from,
        action: item.isMutual ? 'accepted your friend request' : 'sent you a friend request',
        text: item.isMutual ? 'You are friends now.' : undefined,
        link: item.from.accessHash
          ? {
              to: personPath(item.from),
              label: item.from.friendship === 'incomingRequest' ? 'Respond' : 'Open profile',
            }
          : undefined,
        icon: item.isMutual ? UserCheck : UserPlus,
        tone: 'friend',
      };
    case 'unknown':
      return {
        subject: 'Friendly',
        action: 'new activity',
        text: 'This activity is not supported by the app yet.',
        icon: Bell,
        tone: 'other',
      };
  }
}

export function ActivityPage() {
  const { query, read, isReading } = useActivity();
  // Opening the page reads everything loaded. Events that were unread stay marked as new
  // until the user leaves the page, so a visit still shows what arrived since the last one.
  const [fresh, setFresh] = useState<ReadonlySet<number>>(() => new Set());
  const attempted = useRef(new Set<number>());
  const [retry, setRetry] = useState(0);
  const items = query.data?.items ?? [];
  useEffect(() => {
    if (isReading) return;
    const unread = (query.data?.items ?? [])
      .filter((item) => !item.isRead && !attempted.current.has(item.id))
      .map((item) => item.id);
    if (!unread.length) return;
    unread.forEach((id) => attempted.current.add(id));
    setFresh((current) => new Set([...current, ...unread]));
    void read(unread);
  }, [query.data, isReading, read, retry]);
  return (
    <section className="page-content">
      <PageHeader>
        <div>
          <h1>Notifications</h1>
        </div>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              aria-label="Refresh notifications"
              disabled={query.isFetching || isReading}
              onClick={() => {
                // A refresh retries events whose read request failed during this visit.
                attempted.current.clear();
                setRetry((value) => value + 1);
                void query.refetch();
              }}
            >
              <RefreshCw className={query.isFetching ? 'animate-spin' : ''} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Refresh notifications</TooltipContent>
        </Tooltip>
      </PageHeader>
      {query.isError && (
        <ErrorNotice message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      )}
      {query.data?.complete === false && (
        <Alert className="my-4" role="status">
          <AlertDescription>Only part of your history is loaded.</AlertDescription>
        </Alert>
      )}
      {query.isPending ? (
        <Loading>Loading notifications…</Loading>
      ) : items.length === 0 ? (
        <EmptyState title={query.isError ? 'Could not load activity' : 'No notifications yet'}>
          {query.isError
            ? 'Try again when your connection is restored.'
            : 'New replies, mentions and friend requests will appear here automatically while the app is open.'}
        </EmptyState>
      ) : (
        <ul className="activity-list">
          {items.map((item) => {
            const view = eventView(item);
            const isNew = !item.isRead || fresh.has(item.id);
            return (
              <li key={item.id} className={`activity-row ${isNew ? 'unread' : ''}`}>
                <span className="event-avatar">
                  <Avatar
                    name={view.actor?.nickname || 'Friendly'}
                    file={view.actor?.avatar}
                    frozen={view.actor?.isFrozen}
                  />
                  <span className="event-kind" data-tone={view.tone} aria-hidden="true">
                    <view.icon />
                  </span>
                </span>
                <div className="event-body">
                  <div className="event-title">
                    {typeof view.subject === 'string' ? (
                      <strong>{view.subject}</strong>
                    ) : (
                      <PersonLink person={view.subject} />
                    )}
                    <span>{view.action}</span>
                    {view.target && <PersonLink person={view.target} />}
                  </div>
                  {view.post && <PostExcerpt post={view.post} className="event-text" />}
                  {view.quote && <PostExcerpt post={view.quote} className="event-quote" />}
                  {view.text !== undefined && <p className="event-text">{view.text}</p>}
                  <div className="event-meta">
                    {view.isPrivate && <PrivatePostIndicator />}
                    <Timestamp instant={item.instant} />
                    {isNew && <Badge variant="secondary">New</Badge>}
                  </div>
                  {view.link && (
                    <div className="event-actions">
                      <Button asChild variant="link" className="px-0">
                        <Link
                          to={view.link.to}
                          state={
                            view.link.unreadId != null
                              ? { unreadId: view.link.unreadId }
                              : undefined
                          }
                        >
                          {view.link.label}
                          <ArrowUpRight />
                        </Link>
                      </Button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <footer className="activity-footer" role="status">
        <span>
          {query.dataUpdatedAt
            ? `Updated at ${new Date(query.dataUpdatedAt).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}`
            : 'Waiting for an update'}
        </span>
      </footer>
    </section>
  );
}
