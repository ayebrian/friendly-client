import { Fragment } from 'react';
import { Timestamp } from '../../shared/timestamp';
import { Link } from 'react-router';
import { MoreHorizontal, Pencil, Repeat2, Reply, Trash2 } from 'lucide-react';
import type { Post } from '../../domain/models';
import { Avatar } from '../../shared/feedback';
import { Markdown } from '../../shared/markdown';
import { PersonLink, PersonAvatarLink } from '../../shared/people';
import { postPath } from '../../shared/links';
import { Button } from '../../shared/ui/button';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '../../shared/ui/dropdown-menu';
import { ConfirmAction } from '../../shared/confirm-action';
import { PrivatePostIndicator } from '../../shared/private-post-indicator';
import { useRuntime } from '../../shared/runtime';
import { ReplyReference } from './ReplyReference';

export function PostCard({
  post,
  main = false,
  onReply,
  hasReplyDraft,
  onEdit,
  onDelete,
  canShare = false,
  onToggleShare,
  requestedShare,
  busy = false,
  replyTo,
  anchorId,
  replyTargetId,
  openThread = false,
  highlight = false,
}: {
  post: Post;
  main?: boolean;
  onReply?: () => void;
  hasReplyDraft?: boolean;
  onEdit?: () => void;
  onDelete?: () => Promise<unknown>;
  /** Friendly shares only root posts; the card itself excludes private and own ones. */
  canShare?: boolean;
  onToggleShare?: () => void;
  /** The state a running share request asked for. */
  requestedShare?: boolean;
  busy?: boolean;
  replyTo?: Post;
  anchorId?: string;
  replyTargetId?: string;
  openThread?: boolean;
  highlight?: boolean;
}) {
  const { userId } = useRuntime();
  const participants = (post.replyPreviews ?? [])
    .filter((person, index, all) => all.findIndex((p) => p.id === person.id) === index)
    .slice(0, 3);
  const sharers = (post.sharedBy ?? []).filter(
    (person, index, all) => all.findIndex((p) => p.id === person.id) === index,
  );
  const isShared = requestedShare ?? sharers.some((person) => person.id === userId);
  const showShare =
    canShare && !post.deleted && !post.isPrivate && post.owner.id !== userId && !!onToggleShare;
  const canOpen = openThread && !post.deleted;
  const unread = post.newUnreadId != null;
  return (
    <article
      id={anchorId}
      data-latest-unread={highlight || undefined}
      tabIndex={anchorId ? -1 : undefined}
      className={`post-card${main ? ' main-post' : ''}${post.deleted ? ' deleted-post' : ''}${
        canOpen ? ' openable' : ''
      }`}
    >
      {canOpen && (
        <Link
          className="post-open"
          to={postPath(post)}
          state={unread ? { unreadId: post.newUnreadId } : undefined}
          aria-description={unread ? 'New replies' : undefined}
          aria-label={`Open ${post.owner.nickname}'s post in a thread`}
          onClick={(event) => {
            // Keep text selection from turning into navigation.
            if (window.getSelection()?.toString()) event.preventDefault();
          }}
        />
      )}
      {!post.deleted && (
        <div className="post-avatar">
          <PersonAvatarLink person={post.owner} />
        </div>
      )}
      <div className="post-content">
        {!post.deleted && !!sharers.length && (
          <div className="post-shared-by">
            <Repeat2 aria-hidden="true" />
            <span>Shared by</span>
            {sharers.map((person, index) => (
              <Fragment key={person.id}>
                {index > 0 && <span aria-hidden="true">·</span>}
                <PersonLink person={person} avatar />
              </Fragment>
            ))}
          </div>
        )}
        <header className="post-header">
          {post.deleted ? (
            <span className="muted">Post deleted</span>
          ) : (
            <PersonLink person={post.owner} />
          )}
          <div className="post-meta">
            {post.isPrivate && <PrivatePostIndicator />}
            <Timestamp instant={post.instant} />
            {post.edited && <span>edited</span>}
          </div>
          {!post.deleted && userId === post.owner.id && onEdit && onDelete && (
            <div className="post-options">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label="Post options" disabled={busy}>
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={onEdit} disabled={busy}>
                    <Pencil />
                    Edit
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <ConfirmAction
                title="Delete this post?"
                description="The post will be deleted. Other people’s replies will stay in the thread."
                action="Delete"
                onConfirm={onDelete}
              >
                <Button variant="ghost" size="icon" aria-label="Delete post" disabled={busy}>
                  <Trash2 />
                </Button>
              </ConfirmAction>
            </div>
          )}
        </header>
        {replyTo && <ReplyReference post={replyTo} targetId={replyTargetId} />}
        {!post.deleted && <Markdown text={post.text} entities={post.entities} />}
        {!post.deleted && (
          <footer className="post-footer">
            {onReply ? (
              <Button variant="ghost" onClick={onReply} disabled={busy}>
                <Reply />
                {hasReplyDraft ? 'Continue reply' : 'Reply'}
              </Button>
            ) : (
              <Button asChild variant="ghost">
                <Link to={postPath(post)} state={{ reply: true }}>
                  <Reply />
                  Reply
                </Link>
              </Button>
            )}
            {showShare && (
              <Button
                variant="ghost"
                aria-pressed={isShared}
                className={isShared ? 'share-active' : undefined}
                onClick={onToggleShare}
                disabled={busy || requestedShare !== undefined}
              >
                <Repeat2 aria-hidden="true" />
                {isShared ? 'Shared' : 'Share'}
              </Button>
            )}
            {unread && (
              <span
                className="unread-dot"
                role="img"
                aria-label="New replies"
                title="New replies"
              />
            )}
            {!!participants.length && (
              <span
                className="reply-participants"
                role="img"
                title={`${participants.map((p) => p.nickname).join(', ')} in this thread`}
                aria-label={`${participants.map((p) => p.nickname).join(', ')} replied`}
              >
                {participants.map((person) => (
                  <Avatar
                    key={person.id}
                    name={person.nickname}
                    file={person.avatar}
                    frozen={person.isFrozen}
                  />
                ))}
              </span>
            )}
          </footer>
        )}
      </div>
    </article>
  );
}
