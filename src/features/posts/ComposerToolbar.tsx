import { ClipboardPaste, Eye, ImagePlus, Loader2, Lock, LockOpen, Pencil, X } from 'lucide-react';
import type { ReactElement } from 'react';
import { Button } from '../../shared/ui/button';
import { Toggle } from '../../shared/ui/toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../shared/ui/tooltip';

export const mediaHelp = 'Photos, GIFs, video and audio · up to 5 MB each.';

function Hint({ label, children }: { label: string; children: ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function ComposerToolbar({
  pending,
  uploading,
  blocked,
  preview,
  privatePost,
  submitLabel,
  addMedia,
  pasteMedia,
  onPrivateChange,
  togglePreview,
  onCancel,
}: {
  pending: boolean;
  uploading: boolean;
  blocked: boolean;
  preview: boolean;
  privatePost: boolean;
  submitLabel: string;
  addMedia: () => void;
  pasteMedia: () => void;
  onPrivateChange?: (value: boolean) => void;
  togglePreview: () => void;
  onCancel?: () => void;
}) {
  const PreviewIcon = preview ? Pencil : Eye;
  const previewLabel = preview ? 'Editor' : 'Preview';
  const PrivacyIcon = privatePost ? Lock : LockOpen;
  const action = uploading
    ? 'Uploading…'
    : pending
      ? 'Sending…'
      : privatePost
        ? 'Post privately'
        : submitLabel;
  return (
    <div className="composer-toolbar">
      <Hint label={mediaHelp}>
        <Button
          type="button"
          variant="ghost"
          aria-label="Add media"
          disabled={pending}
          onClick={addMedia}
        >
          <ImagePlus aria-hidden="true" />
          <span>Media</span>
        </Button>
      </Hint>
      {typeof navigator.clipboard?.read === 'function' && (
        <Hint label="Paste media">
          <Button
            type="button"
            variant="ghost"
            aria-label="Paste media"
            disabled={pending}
            onClick={pasteMedia}
          >
            <ClipboardPaste aria-hidden="true" />
            <span>Paste</span>
          </Button>
        </Hint>
      )}
      {onPrivateChange && (
        <Hint label={privatePost ? 'Switch to public' : 'Make post private'}>
          <Toggle
            type="button"
            pressed={privatePost}
            className="max-sm:min-h-11"
            disabled={pending}
            size="lg"
            aria-label="Private post"
            onPressedChange={onPrivateChange}
          >
            <PrivacyIcon aria-hidden="true" />
            <span>Private post</span>
          </Toggle>
        </Hint>
      )}
      <Hint label={previewLabel}>
        <Button
          type="button"
          variant="ghost"
          aria-label={previewLabel}
          disabled={pending}
          onClick={togglePreview}
        >
          <PreviewIcon aria-hidden="true" />
          <span>{previewLabel}</span>
        </Button>
      </Hint>
      {onCancel && (
        <Hint label="Cancel">
          <Button
            type="button"
            variant="ghost"
            aria-label="Cancel"
            disabled={pending}
            onClick={onCancel}
          >
            <X aria-hidden="true" />
            <span>Cancel</span>
          </Button>
        </Hint>
      )}
      <Button
        type="submit"
        className="composer-submit"
        aria-label={action}
        aria-keyshortcuts="Control+Enter Meta+Enter"
        disabled={pending || blocked}
      >
        {pending ? (
          <Loader2 className="motion-safe:animate-spin" aria-hidden="true" />
        ) : (
          privatePost && <Lock aria-hidden="true" />
        )}
        <span>{pending ? action : submitLabel}</span>
        {!pending && (
          <span className="short-action">
            {submitLabel === 'Send reply' ? 'Send' : submitLabel}
          </span>
        )}
      </Button>
    </div>
  );
}
