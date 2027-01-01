import { useInfiniteQuery } from '@tanstack/react-query';
import type { FileDescriptor } from '../../domain/models';
import { ErrorNotice } from '../../shared/feedback';
import { errorMessage } from '../../shared/errors';
import { useRuntime } from '../../shared/runtime';
import { Button } from '../../shared/ui/button';
import { PostCard } from './PostCard';
import { PostListSkeleton } from './PostListSkeleton';
import { usePostShare } from './use-post-share';

export function ProfilePosts({ author }: { author: FileDescriptor }) {
  const { gateway } = useRuntime();
  const share = usePostShare();
  const query = useInfiniteQuery({
    queryKey: ['posts', 'by-author', author.id, author.accessHash],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => gateway.postsByAuthor(author, pageParam, signal),
    getNextPageParam: (last, _pages, _param, params) =>
      last.nextCursor && !params.includes(last.nextCursor) ? last.nextCursor : undefined,
  });
  const posts = [
    ...new Map(
      query.data?.pages.flatMap((page) => page.items.map((post) => [post.id, post] as const)),
    ).values(),
  ];
  return (
    <section className="profile-posts" aria-label="Profile posts">
      {query.isPending && <PostListSkeleton count={2} />}
      <div className="post-list">
        {posts.map((post) => (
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
      {query.isSuccess && posts.length === 0 && <p className="muted">No posts to show yet.</p>}
      {query.isError && (
        <ErrorNotice
          message={errorMessage(query.error)}
          onRetry={() =>
            void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())
          }
        />
      )}
      {query.hasNextPage && !query.isError && (
        <Button
          className="load-more"
          variant="outline"
          disabled={query.isFetching}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? 'Loading…' : 'More posts'}
        </Button>
      )}
    </section>
  );
}
