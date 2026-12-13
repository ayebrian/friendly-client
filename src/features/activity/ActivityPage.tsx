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
import type { ActivityEvent, Person } from '../../domain/models';
import { richTextExcerpt } from '../../shared/rich-text';

interface EventView {
  /** Bold text shown before the action, for events where the person is not the one acting. */
  lead?: string;
  actor?: Person;
  action: string;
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
        action: 'replied to your post',
        isPrivate: item.post.isPrivate,
        text: richTextExcerpt(item.post.text, item.post.entities),
        link: { to: postPath(item.post), label: 'Open reply' },
        icon: MessageCircle,
        tone: 'reply',
      };
    case 'indirectReplies':
      return {
        lead: 'New replies',
        actor: item.post.owner,
        action: 'in a thread by',
        isPrivate: item.post.isPrivate || item.commonDenominator.isPrivate,
        text: richTextExcerpt(item.post.text, item.post.entities),
        link: {
          to: postPath(item.commonDenominator),
          label: 'Open replies',
          unreadId: item.commonDenominator.newUnreadId,
        },
        icon: MessagesSquare,
        tone: 'reply',
      };
    case 'mention':
      return {
        actor: item.post.owner,
        action: 'mentioned you in a post',
        isPrivate: item.post.isPrivate,
        text: richTextExcerpt(item.post.text, item.post.entities),
        link: { to: postPath(item.post), label: 'Open post' },
        icon: AtSign,
        tone: 'mention',
      };
    case 'friendRequest':
      return {
        actor: item.from,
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
                  <Avatar name={view.actor?.nickname || 'Friendly'} file={view.actor?.avatar} />
                  <span className="event-kind" data-tone={view.tone} aria-hidden="true">
                    <view.icon />
                  </span>
                </span>
                <div className="event-body">
                  <div className="event-title">
                    {view.lead && <strong>{view.lead}</strong>}
                    {view.lead && <span>{view.action}</span>}
                    {view.actor ? <PersonLink person={view.actor} /> : <strong>Friendly</strong>}
                    {!view.lead && <span>{view.action}</span>}
                  </div>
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
