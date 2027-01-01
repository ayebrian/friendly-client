import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { Post } from '../../domain/models';
import { errorMessage } from '../../shared/errors';
import { useRuntime } from '../../shared/runtime';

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
  /** The state asked for, by post, until refreshed posts confirm it. */
  const [requested, setRequested] = useState<ReadonlyMap<number, boolean>>(() => new Map());
  // Not useOperation: leaving the page must not cancel a share already requested.
  // Signing out still does, through the gateway's session signal.
  const operation = useMutation({
    mutationFn: ({ post, share }: { post: Post; share: boolean }) =>
      share
        ? gateway.sharePost(post.id, post.accessHash)
        : gateway.unsharePost(post.id, post.accessHash),
  });
  async function toggleShare(post: Post) {
    if (requested.has(post.id)) return;
    const share = !post.sharedBy?.some((person) => person.id === userId);
    setRequested((current) => new Map(current).set(post.id, share));
    try {
      await operation.mutateAsync({ post, share });
      await Promise.all([
        client.invalidateQueries({ queryKey: ['posts'] }),
        client.invalidateQueries({ queryKey: ['thread'] }),
      ]);
    } catch (error) {
      if (isAbortError(error)) return;
      toast.error(errorMessage(error));
    } finally {
      setRequested((current) => {
        const next = new Map(current);
        next.delete(post.id);
        return next;
      });
    }
  }
  return {
    toggleShare,
    requestedShare: (postId: number) => requested.get(postId),
  };
}
