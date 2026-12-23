import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Repeat2 } from 'lucide-react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import type { Person, Post } from '../../domain/models';
import { errorMessage } from '../../shared/errors';
import { personPath } from '../../shared/links';
import { useRuntime } from '../../shared/runtime';
import { Button } from '../../shared/ui/button';

const namedPeople = 2;

/** Says who brought the post here: its author may be a stranger to the reader. */
export function SharedBy({ people }: { people: Person[] }) {
  const { userId } = useRuntime();
  // The reader's own share comes first, so taking it back is noticeable.
  const ordered = [...people].sort((a, b) => Number(b.id === userId) - Number(a.id === userId));
  const named = ordered.length > namedPeople + 1 ? ordered.slice(0, namedPeople) : ordered;
  const others = ordered.length - named.length;
  return (
    <div className="shared-by">
      <Repeat2 aria-hidden="true" />
      <span>
        {named.map((person, index) => (
          <span key={person.id}>
            {index > 0 && (index === named.length - 1 && !others ? ' and ' : ', ')}
            {person.id === userId ? (
              'You'
            ) : person.accessHash ? (
              <Link to={personPath(person)}>{person.nickname}</Link>
            ) : (
              person.nickname
            )}
          </span>
        ))}
        {others > 0 && ` and ${others} more`} shared
      </span>
    </div>
  );
}

export function ShareButton({ post }: { post: Post }) {
  const { gateway, userId } = useRuntime();
  const client = useQueryClient();
  const share = useMutation({
    // Not tied to this card: leaving the page must not cancel a share already requested.
    mutationFn: (shared: boolean) => gateway.sharePost(post, shared),
    onSuccess: () =>
      Promise.all(['posts', 'thread'].map((key) => client.invalidateQueries({ queryKey: [key] }))),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const saved = !!post.sharedBy?.some((person) => person.id === userId);
  // Show the requested state until refreshed posts confirm it.
  const shared = share.isPending ? share.variables : saved;
  return (
    <Button
      variant="ghost"
      className="share-post"
      aria-pressed={shared}
      aria-label="Share"
      disabled={share.isPending}
      onClick={() => share.mutate(!saved)}
    >
      <Repeat2 aria-hidden="true" />
      {shared ? 'Shared' : 'Share'}
    </Button>
  );
}
