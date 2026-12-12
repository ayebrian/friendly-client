import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { useRuntime } from './runtime';
import { Button } from './ui/button';
import { AcceptInvitationForm } from './invitation-form';

/** True once the friends list has loaded and is empty: the account has no way in yet. */
export function useNoFriends(): boolean {
  const { gateway } = useRuntime();
  const friends = useQuery({
    queryKey: ['friends'],
    queryFn: ({ signal }) => gateway.friends(signal),
  });
  return friends.isSuccess && friends.data.length === 0;
}

/**
 * An account without friends sees nothing, so its empty screens lead to the one way in:
 * accept a friend's invitation right here, or create one to send.
 */
export function FirstFriendCard({ id }: { id: string }) {
  if (!useNoFriends()) return null;
  return (
    <section className="first-friend" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Have an invitation?</h2>
      <p className="muted">
        Friendly shows posts from your friends. Paste the link a friend sent you to join their
        circle.
      </p>
      <AcceptInvitationForm
        id={`${id}-link`}
        onAccepted={() => toast.success('You are now friends')}
      />
      <p className="first-friend-alternative muted">
        No invitation yet?{' '}
        <Button asChild variant="link">
          <Link to="/invite">Invite a friend</Link>
        </Button>
      </p>
    </section>
  );
}
