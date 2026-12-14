import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Person } from '../../domain/models';
import { useRuntime } from '../../shared/runtime';

// Keep the name the author chose so a vanished friend stays recognizable.
export type Recipient = Pick<Person, 'id' | 'nickname'>;

function hasMissingRecipients(recipients: Recipient[], friends: Person[]) {
  const ids = new Set(friends.map((friend) => friend.id));
  return recipients.some((person) => !ids.has(person.id));
}

export function usePrivateAudience(privatePost: boolean, recipients: Recipient[]) {
  const { gateway } = useRuntime();
  const client = useQueryClient();
  const friends = useQuery({
    queryKey: ['friends'],
    queryFn: ({ signal }) => gateway.friends(signal),
    enabled: privatePost,
    refetchOnMount: 'always',
  });
  const missing =
    privatePost && friends.isSuccess && hasMissingRecipients(recipients, friends.data);
  const blocked =
    privatePost && (!recipients.length || !friends.isSuccess || friends.isFetching || missing);
  function verifyAudience(selected?: Recipient[]) {
    if (!selected) return;
    // The list can change while media uploads or while the tab is in the background.
    const state = client.getQueryState<Person[]>(['friends']);
    if (
      !selected.length ||
      state?.status !== 'success' ||
      state.fetchStatus !== 'idle' ||
      hasMissingRecipients(selected, state.data ?? [])
    ) {
      throw new Error('Review your recipients before posting.');
    }
  }
  return { friends, missing, blocked, verifyAudience };
}
