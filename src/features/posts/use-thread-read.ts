import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import type { FileDescriptor } from '../../domain/models';
import { useRuntime } from '../../shared/runtime';
import { useOperation } from '../../shared/use-operation';

/** Reading a post also reads related activity. Let the server decide which branches were covered. */
export function useThreadRead(post: FileDescriptor | null | undefined, hasUnread: boolean) {
  const { gateway } = useRuntime();
  const client = useQueryClient();
  const { mutate, isError } = useOperation(async (target: FileDescriptor, signal) => {
    await gateway.readThread(target.id, target.accessHash, signal);
    signal.throwIfAborted();
    void client.invalidateQueries({ queryKey: ['activity'] });
    void client.invalidateQueries({ queryKey: ['posts'] });
    // Avoid interrupting a "More replies" request or guessing the remaining unread IDs.
    void client.invalidateQueries(
      { queryKey: ['thread'], refetchType: hasUnread ? 'active' : 'none' },
      { cancelRefetch: false },
    );
  });
  const id = post?.id;
  const accessHash = post?.accessHash;
  useEffect(() => {
    if (id == null || !accessHash) return;
    const target = { id, accessHash };
    let frame = 0;
    function schedule() {
      cancelAnimationFrame(frame);
      if (document.hidden) return;
      frame = requestAnimationFrame(() => {
        if (document.hidden) return;
        document.removeEventListener('visibilitychange', schedule);
        mutate(target);
      });
    }
    document.addEventListener('visibilitychange', schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', schedule);
    };
  }, [accessHash, id, mutate]);

  return isError && post ? () => mutate(post) : undefined;
}
