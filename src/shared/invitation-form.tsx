import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useRuntime } from './runtime';
import { useOperation } from './use-operation';
import { parseInvitation } from './links';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Field, FieldLabel, FieldError } from './ui/field';
import { ErrorNotice } from './feedback';
import { errorMessage } from './errors';

const schema = z.object({
  link: z.string().refine((v) => !!parseInvitation(v), 'Paste the full Friendly invitation link.'),
});

/** Queries a new friendship changes: the circle, discovery, people, activity and the feed. */
const FRIENDSHIP_QUERIES = ['friends', 'discover', 'person', 'activity', 'posts'];

/**
 * Accepts a friend's invitation link. With `onAccepted` the caller reports success (the form
 * may unmount once the circle is no longer empty); without it the form shows where to go next.
 */
export function AcceptInvitationForm({
  id = 'invite-link',
  initialLink = '',
  onAccepted,
}: {
  id?: string;
  initialLink?: string;
  onAccepted?: () => void;
}) {
  const { gateway, userId } = useRuntime();
  const client = useQueryClient();
  const [accepted, setAccepted] = useState(false);
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { link: initialLink } });
  const accept = useOperation(async (link: string, signal) => {
    const invitation = parseInvitation(link)!;
    // Token links carry no user ID: the invitation this account last created identifies its own.
    if (invitation.userId === userId || invitation.token === client.getQueryData(['invitation']))
      throw new Error('This is your own invitation. Send it to a friend.');
    const result = await gateway.acceptInvitation(invitation.token, signal);
    if (result === 'FriendTokenExpired')
      throw new Error('This invitation has expired. Ask your friend for a new link.');
  });
  const pending = accept.isPending || form.formState.isSubmitting;
  const errorId = `${id}-error`;
  if (accepted)
    return (
      <div className="invitation-accepted">
        <p role="status">All set. You are now friends.</p>
        <div className="inline-actions">
          <Button asChild>
            <Link to="/community">Open your feed</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/friends">See your friends</Link>
          </Button>
        </div>
      </div>
    );
  return (
    <form
      className="editor-form"
      noValidate
      onSubmit={form.handleSubmit(async ({ link }) => {
        try {
          await accept.mutateAsync(link);
          // Accepting can settle a pending friend-request notification on the server.
          await Promise.all(
            FRIENDSHIP_QUERIES.map((key) => client.invalidateQueries({ queryKey: [key] })),
          );
          if (onAccepted) onAccepted();
          else setAccepted(true);
        } catch {
          /* error below */
        }
      })}
    >
      <Field data-invalid={!!form.formState.errors.link}>
        <FieldLabel htmlFor={id}>Your friend’s link</FieldLabel>
        <Input
          id={id}
          autoComplete="off"
          disabled={pending}
          placeholder="https://invite.getfriend.ly/…"
          aria-invalid={!!form.formState.errors.link}
          aria-describedby={errorId}
          {...form.register('link', { onChange: () => accept.reset() })}
        />
        <FieldError id={errorId} errors={[form.formState.errors.link]} />
      </Field>
      {accept.isError && <ErrorNotice message={errorMessage(accept.error)} />}
      <Button type="submit" disabled={pending}>
        {pending ? 'Adding…' : 'Accept invitation'}
      </Button>
    </form>
  );
}
