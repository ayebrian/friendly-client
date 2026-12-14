import { useEffect, useState } from 'react';
import type { DraftFields, openPostDraft } from '../../shared/post-drafts';

type SaveState = 'saved' | 'saving' | 'unavailable';

/** Keep only the latest write's status, even if a large file is still being stored. */
export function useDraftSave(
  draft: ReturnType<typeof openPostDraft> | undefined,
  { text, privatePost, recipients }: DraftFields,
  attachments: { file: File }[],
  restoring: boolean,
) {
  const hasDraft = !!draft && (!!text || privatePost || attachments.length > 0);
  const [status, setStatus] = useState<SaveState>('saving');
  useEffect(() => {
    if (!draft || restoring) return;
    if (!hasDraft) {
      draft.clear();
      return;
    }
    let active = true;
    const files = attachments.map((attachment) => attachment.file);
    if (files.length) setStatus('saving');
    void draft.save({ text, privatePost, recipients }, files).then(
      () => {
        if (active) setStatus('saved');
      },
      () => {
        if (active) setStatus('unavailable');
      },
    );
    return () => {
      active = false;
    };
  }, [draft, text, privatePost, recipients, attachments, hasDraft, restoring]);
  return hasDraft && !restoring ? status : null;
}
