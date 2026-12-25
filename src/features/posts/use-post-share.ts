import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { Post } from '../../domain/models';
import { errorMessage } from '../../shared/errors';
import { useRuntime } from '../../shared/runtime';
import { useOperation } from '../../shared/use-operation';

function isAbortError(error: unknown) {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

/** Share or unshare a root post and refresh feed/thread caches. */
export function usePostShare() {
  const { gateway, userId } = useRuntime();
  const client = useQueryClient();
  const [pendingIds, setPendingIds] = useState<ReadonlySet<number>>(() => new Set());
  const operation = useOperation(
    async ({ post, shared }: { post: Post; shared: boolean }, signal) => {
      if (shared) await gateway.unsharePost(post.id, post.accessHash, signal);
      else await gateway.sharePost(post.id, post.accessHash, signal);
    },
  );
  async function toggleShare(post: Post) {
    if (pendingIds.has(post.id)) return;
    const shared = !!post.sharedBy?.some((person) => person.id === userId);
    setPendingIds((current) => {
      const next = new Set(current);
      next.add(post.id);
      return next;
    });
    try {
      await operation.mutateAsync({ post, shared });
      await Promise.all([
        client.invalidateQueries({ queryKey: ['posts'] }),
        client.invalidateQueries({ queryKey: ['thread'] }),
      ]);
    } catch (error) {
      if (isAbortError(error)) return;
      toast.error(errorMessage(error));
    } finally {
      setPendingIds((current) => {
        if (!current.has(post.id)) return current;
        const next = new Set(current);
        next.delete(post.id);
        return next;
      });
    }
  }
  return {
    toggleShare,
    isPending: (postId: number) => pendingIds.has(postId),
  };
}
