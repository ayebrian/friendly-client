import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { SmilePlus } from 'lucide-react';
import { toast } from 'sonner';
import { useRuntime } from '../../shared/runtime';
import {
  defaultQuickReactions,
  emojiInput,
  isSingleEmoji,
  maxQuickReactions,
  useQuickReactions,
} from '../../shared/quick-reactions';
import { Button } from '../../shared/ui/button';
import { Toggle } from '../../shared/ui/toggle';
import { Input } from '../../shared/ui/input';
import { Field, FieldError, FieldLabel } from '../../shared/ui/field';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '../../shared/ui/dialog';

/** Offered in the editor besides the default set; any other emoji can be typed in. */
const suggestions = [
  '😂',
  '🙏',
  '👏',
  '🤔',
  '😮',
  '😢',
  '😍',
  '🙌',
  '💪',
  '✨',
  '👌',
  '😎',
  '🤗',
  '🥳',
  '😅',
  '🤷',
  '🫶',
  '💙',
  '💔',
  '😡',
  '🌚',
  '🍿',
  '☕',
  '👎',
];

export function QuickReactions({
  action,
  disabled,
  onPick,
}: {
  /** `send` posts the emoji as the whole reply, `insert` adds it to the text. */
  action: 'send' | 'insert';
  disabled: boolean;
  onPick: (emoji: string) => void;
}) {
  const { userId } = useRuntime();
  const [reactions, save] = useQuickReactions(userId);
  return (
    <div className="quick-reactions" role="group" aria-label="Quick reactions">
      <div className="quick-reaction-list">
        {reactions.map((emoji) => (
          <Button
            key={emoji}
            type="button"
            variant="outline"
            className="quick-reaction"
            aria-label={action === 'send' ? `React with ${emoji}` : `Insert ${emoji}`}
            disabled={disabled}
            // Keep the caret in the editor so the emoji lands where the author was typing.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onPick(emoji)}
          >
            <span aria-hidden="true">{emoji}</span>
          </Button>
        ))}
      </div>
      <ReactionSetEditor reactions={reactions} save={save} disabled={disabled} />
    </div>
  );
}

const customEmoji = z.object({
  emoji: z
    .string()
    .transform((value, context) => {
      const { emoji, unknown } = emojiInput(value);
      if (!unknown) return emoji;
      context.addIssue({ code: 'custom', message: `No emoji is called ${unknown}.` });
      return z.NEVER;
    })
    .refine((items) => items.length > 0, 'Enter an emoji.')
    .refine((items) => items.every(isSingleEmoji), 'Only emoji can be quick reactions.'),
});

function ReactionSetEditor({
  reactions,
  save,
  disabled,
}: {
  reactions: readonly string[];
  save: (next: readonly string[]) => boolean;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  // Toggled-off emoji stay in place while the sheet is open, so nothing jumps under a finger.
  const [candidates, setCandidates] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const form = useForm({ resolver: zodResolver(customEmoji), defaultValues: { emoji: '' } });
  const full = selected.size >= maxQuickReactions;

  function reset(next: readonly string[]) {
    setCandidates([...new Set([...next, ...defaultQuickReactions, ...suggestions])]);
    setSelected(new Set(next));
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          reset(reactions);
          form.reset();
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="quick-reaction quick-reaction-edit"
          aria-label="Edit quick reactions"
          disabled={disabled}
        >
          <SmilePlus aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="recipient-sheet reaction-sheet sm:max-w-120"
      >
        <div className="recipient-header">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <DialogTitle>Quick reactions</DialogTitle>
          <Button
            type="button"
            variant="ghost"
            className="recipient-done"
            onClick={() => {
              if (!save(candidates.filter((emoji) => selected.has(emoji))))
                toast.error('This browser did not let Friendly save your reactions.');
              setOpen(false);
            }}
          >
            Save
          </Button>
        </div>
        <DialogDescription className="sr-only">
          Choose up to {maxQuickReactions} emoji to show under replies.
        </DialogDescription>
        <div className="reaction-grid" role="group" aria-label="Emoji">
          {candidates.map((emoji) => {
            const on = selected.has(emoji);
            return (
              <Toggle
                key={emoji}
                className="reaction-option"
                pressed={on}
                disabled={!on && full}
                aria-label={emoji}
                onPressedChange={(pressed) => {
                  const next = new Set(selected);
                  if (pressed) next.add(emoji);
                  else next.delete(emoji);
                  setSelected(next);
                }}
              >
                {emoji}
              </Toggle>
            );
          })}
        </div>
        {full && <p className="muted">Your set is full. Turn one off to add another.</p>}
        <form
          className="reaction-custom"
          noValidate
          onSubmit={(event) => {
            // The sheet is portaled, but React still bubbles submit to the post form.
            event.stopPropagation();
            void form.handleSubmit(({ emoji }) => {
              const added = emoji.filter((item) => !selected.has(item));
              if (selected.size + added.length > maxQuickReactions) {
                form.setError('emoji', {
                  message: `A set holds up to ${maxQuickReactions} emoji.`,
                });
                return;
              }
              setCandidates((current) => [...new Set([...current, ...added])]);
              setSelected(new Set([...selected, ...added]));
              form.reset();
            })(event);
          }}
        >
          <Field data-invalid={!!form.formState.errors.emoji}>
            <FieldLabel htmlFor="reaction-custom-input">Other emoji</FieldLabel>
            <div className="reaction-custom-row">
              <Input
                id="reaction-custom-input"
                autoComplete="off"
                enterKeyHint="done"
                aria-invalid={!!form.formState.errors.emoji}
                {...form.register('emoji')}
              />
              <Button type="submit" variant="outline">
                Add
              </Button>
            </div>
            <FieldError errors={[form.formState.errors.emoji]} />
          </Field>
        </form>
        <Button
          type="button"
          variant="ghost"
          className="reaction-reset"
          onClick={() => reset(defaultQuickReactions)}
        >
          Restore the default set
        </Button>
      </DialogContent>
    </Dialog>
  );
}
