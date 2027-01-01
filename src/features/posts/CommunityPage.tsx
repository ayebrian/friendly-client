import { PageHeader } from '../../shared/page-header';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRuntime } from '../../shared/runtime';
import { Button } from '../../shared/ui/button';
import { Avatar, ErrorNotice, EmptyState } from '../../shared/feedback';
import { errorMessage } from '../../shared/errors';
import { PostCard } from './PostCard';
import { PostComposer } from './PostComposer';
import { PostListSkeleton } from './PostListSkeleton';
import { usePostShare } from './use-post-share';
import { useOperation } from '../../shared/use-operation';
import { FirstFriendCard, useNoFriends } from '../../shared/first-friend';
import { Loader2, UserRound } from 'lucide-react';

export function CommunityPage() {
  const { gateway } = useRuntime();
  const client = useQueryClient();
  const noFriends = useNoFriends();
  const share = usePostShare();
  // The same cached profile as the Profile page; a missing photo falls back to the initial.
  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: ({ signal }) => gateway.profile(signal),
  });
  const publish = useOperation((input: { text: string; recipients?: readonly number[] }, signal) =>
    gateway.publish(input.text, undefined, signal, input.recipients),
  );
  const query = useInfiniteQuery({
    queryKey: ['posts'],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => gateway.posts(pageParam, signal),
    getNextPageParam: (last, _pages, _param, params) =>
      last.nextCursor && !params.includes(last.nextCursor) ? last.nextCursor : undefined,
  });
  const items = [
    ...new Map(
      query.data?.pages.flatMap((page) => page.items).map((post) => [post.id, post]) ?? [],
    ).values(),
  ];
  const errorNotice = query.isError && (
    <ErrorNotice
      message={errorMessage(query.error)}
      onRetry={() => void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())}
    />
  );
  return (
    <section className="page-content community-page">
      <PageHeader>
        <div>
          <h1>Home</h1>
          <p>Conversations from the community.</p>
        </div>
      </PageHeader>
      <div className="feed-composer">
        {profile.data ? (
          <Avatar
            name={profile.data.nickname}
            file={profile.data.avatar}
            frozen={profile.data.isFrozen}
          />
        ) : (
          <div className="composer-avatar" aria-hidden="true">
            <UserRound />
          </div>
        )}
        <PostComposer
          compact
          allowPrivate
          label="What is happening?"
          onSubmit={async (text, recipients) => {
            await publish.mutateAsync({ text, recipients });
            await client.invalidateQueries({ queryKey: ['posts'] });
          }}
        />
      </div>
      <FirstFriendCard id="community-invitation" />
      {!items.length && errorNotice}
      {query.isPending ? (
        <PostListSkeleton />
      ) : !items.length && !query.isError ? (
        !noFriends && (
          <EmptyState title="It is quiet here">
            Start a conversation. Share what is on your mind.
          </EmptyState>
        )
      ) : (
        <div className="post-list">
          {items.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              openThread
              canShare
              requestedShare={share.requestedShare(post.id)}
              onToggleShare={() => void share.toggleShare(post)}
            />
          ))}
        </div>
      )}
      {!!items.length && errorNotice}
      {query.isFetchingNextPage && <PostListSkeleton count={2} label="Loading more posts" />}
      {query.hasNextPage && (
        <Button
          className="load-more feed-load-more"
          variant="outline"
          disabled={query.isFetching}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage && (
            <Loader2 className="motion-safe:animate-spin" aria-hidden="true" />
          )}
          {query.isFetchingNextPage ? 'Loading more…' : 'Show more'}
        </Button>
      )}
    </section>
  );
}
