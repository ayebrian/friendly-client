import { useState } from 'react';
import { Check, ChevronRight, Search, X } from 'lucide-react';
import type { Person } from '../../domain/models';
import type { Recipient } from './use-private-audience';
import { Avatar, ErrorNotice, Loading } from '../../shared/feedback';
import { Button } from '../../shared/ui/button';
import { Input } from '../../shared/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '../../shared/ui/dialog';

export function PrivateRecipients({
  friends,
  value,
  onChange,
  disabled,
  loading,
  error,
  retry,
}: {
  friends: Person[];
  value: Recipient[];
  onChange: (value: Recipient[]) => void;
  disabled: boolean;
  loading: boolean;
  error: string | null;
  retry: () => void;
}) {
  const [open, setOpen] = useState(value.length === 0);
  const [draft, setDraft] = useState(value);
  const [filter, setFilter] = useState('');
  const search = filter.trim().toLocaleLowerCase();
  const visible = friends.filter((person) => person.nickname.toLocaleLowerCase().includes(search));
  const available = new Map(friends.map((person) => [person.id, person]));
  const names = new Map<string, number>();
  for (const { nickname } of friends) names.set(nickname, (names.get(nickname) ?? 0) + 1);
  const recipientName = (person: Recipient) =>
    (names.get(person.nickname) ?? 0) > 1 ? `${person.nickname} · #${person.id}` : person.nickname;
  const selectedIds = new Set(draft.map((person) => person.id));
  const missing = draft.filter((person) => !available.has(person.id));

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (next) {
            setDraft(value);
            setFilter('');
          }
          setOpen(next);
        }}
      >
        <DialogTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            disabled={disabled}
            className="recipient-trigger"
            aria-label={value.length ? `Edit recipients (${value.length})` : 'Choose friends'}
          >
            {value.length ? 'Edit' : 'Choose friends'}
            <ChevronRight aria-hidden="true" />
          </Button>
        </DialogTrigger>
        <DialogContent showCloseButton={false} className="recipient-sheet">
          <div className="recipient-header">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <DialogTitle>Recipients</DialogTitle>
            <Button
              type="button"
              variant="ghost"
              className="recipient-done"
              disabled={loading || !!error || !!missing.length || !draft.length}
              onClick={() => {
                onChange(draft);
                setOpen(false);
              }}
            >
              Done
            </Button>
          </div>
          <DialogDescription>
            Selected friends will be mentioned in your private post.
          </DialogDescription>
          {error ? (
            <ErrorNotice message={error} onRetry={retry} />
          ) : loading ? (
            <Loading>Loading friends…</Loading>
          ) : !friends.length && !draft.length ? (
            <p className="muted">Add a friend to send a private post.</p>
          ) : (
            <>
              <div className="recipient-search">
                <Search aria-hidden="true" />
                <Input
                  aria-label="Find friends"
                  placeholder="Find friends"
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.preventDefault();
                  }}
                />
              </div>
              <div className="recipient-list" role="group" aria-label="Friends">
                {missing.map((person) => (
                  <Button
                    type="button"
                    key={person.id}
                    variant="ghost"
                    onClick={() => setDraft(draft.filter((other) => other.id !== person.id))}
                  >
                    <span>{person.nickname} · Unavailable</span> Remove
                  </Button>
                ))}
                {visible.map((person) => {
                  const checked = selectedIds.has(person.id);
                  return (
                    <Button
                      key={person.id}
                      type="button"
                      variant="ghost"
                      aria-pressed={checked}
                      onClick={() =>
                        setDraft(
                          checked
                            ? draft.filter((other) => other.id !== person.id)
                            : [...draft, { id: person.id, nickname: person.nickname }],
                        )
                      }
                    >
                      <Avatar
                        name={person.nickname}
                        file={person.avatar}
                        frozen={person.isFrozen}
                      />
                      <span className="min-w-0 flex-1 truncate text-left">
                        {recipientName(person)}
                      </span>
                      {checked && <Check aria-hidden="true" />}
                    </Button>
                  );
                })}
                {!visible.length && !!friends.length && (
                  <p className="muted py-3">No matching friends.</p>
                )}
              </div>
              <p className="muted" role="status">
                {missing.length
                  ? 'Remove unavailable friends to continue.'
                  : draft.length
                    ? `${draft.length} selected`
                    : 'Choose at least one friend.'}
              </p>
            </>
          )}
        </DialogContent>
      </Dialog>
      {!!value.length && (
        <div className="recipient-chips" aria-label="Selected recipients" role="group">
          {value.map((person) => {
            const current = available.get(person.id);
            const unavailable = !current && !loading && !error;
            const name = unavailable
              ? `${person.nickname} · Unavailable`
              : recipientName(current ?? person);
            return (
              <Button
                type="button"
                variant="secondary"
                key={person.id}
                disabled={disabled}
                aria-label={`Remove ${name}`}
                onClick={() => onChange(value.filter((other) => other.id !== person.id))}
              >
                <span className="truncate">{name}</span>
                <X aria-hidden="true" />
              </Button>
            );
          })}
        </div>
      )}
      {!open && error && <ErrorNotice message={error} onRetry={retry} />}
    </>
  );
}
