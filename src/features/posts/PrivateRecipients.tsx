import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useRuntime } from '../../shared/runtime';
import { ErrorNotice, Loading } from '../../shared/feedback';
import { errorMessage } from '../../shared/errors';
import { Button } from '../../shared/ui/button';
import { Input } from '../../shared/ui/input';

export function PrivateRecipients({
  value,
  onChange,
  disabled,
}: {
  value: number[];
  onChange: (value: number[]) => void;
  disabled: boolean;
}) {
  const { gateway } = useRuntime();
  const label = useId();
  const [filter, setFilter] = useState('');
  const friends = useQuery({
    queryKey: ['friends'],
    queryFn: ({ signal }) => gateway.friends(signal),
  });
  const available = friends.data ?? [];
  const selected = available.filter((person) => value.includes(person.id));
  const visible = available.filter((person) =>
    person.nickname.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()),
  );
  return (
    <section className="space-y-2" aria-labelledby={label}>
      <p className="font-medium text-sm" id={label}>
        Who can see this post?
      </p>
      <p className="muted text-sm">
        Only you and the friends you select. They’ll be mentioned in the post.
      </p>
      {friends.isPending && <Loading>Loading friends…</Loading>}
      {friends.isError && (
        <ErrorNotice message={errorMessage(friends.error)} onRetry={() => void friends.refetch()} />
      )}
      {friends.isSuccess && !available.length && (
        <p className="muted text-sm">Add a friend to send a private post.</p>
      )}
      {!!available.length && (
        <>
          <Input
            aria-label="Find friends"
            placeholder="Find friends"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.preventDefault();
            }}
            disabled={disabled}
          />
          {visible.length ? (
            <div
              className="flex max-h-40 flex-wrap gap-2 overflow-auto py-1"
              role="group"
              aria-label="Recipients"
            >
              {visible.map((person) => {
                const checked = value.includes(person.id);
                return (
                  <Button
                    key={person.id}
                    type="button"
                    variant={checked ? 'secondary' : 'outline'}
                    className="max-w-full max-sm:min-h-11"
                    aria-pressed={checked}
                    disabled={disabled}
                    onClick={() =>
                      onChange(
                        checked ? value.filter((id) => id !== person.id) : [...value, person.id],
                      )
                    }
                  >
                    {checked && <Check aria-hidden="true" />}
                    <span className="truncate">{person.nickname}</span>
                  </Button>
                );
              })}
            </div>
          ) : (
            <p className="muted text-sm">No matching friends.</p>
          )}
          <p className="muted text-sm break-words" role="status">
            {selected.length
              ? `Selected: ${selected.map((person) => person.nickname).join(', ')}`
              : 'No recipients selected.'}
          </p>
        </>
      )}
    </section>
  );
}
