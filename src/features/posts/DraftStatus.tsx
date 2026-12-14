import { Button } from '../../shared/ui/button';
import { ConfirmAction } from '../../shared/confirm-action';

export function DraftStatus({
  saved,
  pending,
  onDiscard,
}: {
  saved: 'saved' | 'saving' | 'unavailable';
  pending: boolean;
  onDiscard: () => void;
}) {
  return (
    <div className="draft-status">
      <span role="status">
        {saved === 'saved'
          ? 'Draft saved'
          : saved === 'saving'
            ? 'Saving draft…'
            : 'Couldn’t save this draft locally.'}
      </span>
      <ConfirmAction
        title="Discard this draft?"
        description="This removes the text and any attached files from this browser."
        action="Discard draft"
        onConfirm={async () => onDiscard()}
      >
        <Button type="button" variant="link" disabled={pending}>
          Discard
        </Button>
      </ConfirmAction>
    </div>
  );
}
