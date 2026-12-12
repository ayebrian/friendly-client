import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { ClipboardPaste, Lock, Paperclip, X } from 'lucide-react';
import { toast } from 'sonner';
import type { FileDescriptor, RichEntities } from '../../domain/models';
import { Button } from '../../shared/ui/button';
import { Input } from '../../shared/ui/input';
import { Toggle } from '../../shared/ui/toggle';
import { Field, FieldLabel, FieldError } from '../../shared/ui/field';
import { Markdown } from '../../shared/markdown';
import { ErrorNotice } from '../../shared/feedback';
import { errorMessage } from '../../shared/errors';
import { useUnsavedChanges } from '../../shared/use-unsaved';
import { useRuntime } from '../../shared/runtime';
import { useOperation } from '../../shared/use-operation';
import { MediaTextEditor } from '../../shared/media-text-editor';
import { readClipboardMedia } from '../../shared/media-transfer';
import { maxAttachments, mediaAccept, mediaFile, mediaMarkup } from './media';
import { PrivateRecipients } from './PrivateRecipients';
import { usePrivateAudience, type Recipient } from './use-private-audience';

type Attachment = { id: number; file: File; preview: string; uploaded?: FileDescriptor };
export type PostComposerHandle = { confirmDiscard: (action: () => void) => void };

export function PostComposer({
  initial = '',
  entities,
  label = 'New post',
  submitLabel = 'Post',
  onSubmit,
  onCancel,
  ref,
  onBusyChange,
  compact = false,
  allowPrivate = false,
}: {
  initial?: string;
  entities?: RichEntities;
  label?: string;
  submitLabel?: string;
  onSubmit: (text: string, privateRecipients?: readonly number[]) => Promise<unknown>;
  onCancel?: () => void;
  ref?: Ref<PostComposerHandle>;
  onBusyChange?: (busy: boolean) => void;
  compact?: boolean;
  allowPrivate?: boolean;
}) {
  const { gateway } = useRuntime();
  const prefix = useId();
  const mediaErrorToast = `media-error-${prefix}`;
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState('');
  const [mediaError, setMediaError] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const currentAttachments = useRef<Attachment[]>([]);
  const nextId = useRef(0);
  const previewUrls = useRef(new Set<string>());
  const picker = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<number | null>(null);
  const [readingClipboard, setReadingClipboard] = useState(false);
  const [lifetime] = useState(() => ({ current: new AbortController() }));
  useEffect(() => {
    lifetime.current = new AbortController();
    const urls = previewUrls.current;
    return () => {
      lifetime.current.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
      toast.dismiss(mediaErrorToast);
    };
  }, [lifetime, mediaErrorToast]);

  const schema = z
    .object({
      text: z
        .string()
        // Whitespace can carry Markdown meaning (indented code and hard line breaks).
        // Only normalize an entirely blank caption, including media-only drafts.
        .transform((text) => (text.trim() ? text : ''))
        .refine(
          (text) => !!text || !!currentAttachments.current.length,
          'Write a few words or add media first.',
        ),
      privatePost: z.boolean(),
      recipients: z.array(z.object({ id: z.number().int().positive(), nickname: z.string() })),
    })
    .refine(({ privatePost, recipients }) => !privatePost || recipients.length > 0, {
      path: ['recipients'],
      message: 'Choose at least one friend.',
    });
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { text: initial, privatePost: false, recipients: [] },
  });
  const privatePost = allowPrivate && form.watch('privatePost');
  const recipients = form.watch('recipients');
  const { friends, missing, blocked, verifyAudience } = usePrivateAudience(privatePost, recipients);
  const send = useOperation(
    async (input: { text: string; files: Attachment[]; recipients?: Recipient[] }, signal) => {
      verifyAudience(input.recipients);
      const snippets: string[] = [];
      for (const attachment of input.files) {
        let descriptor = attachment.uploaded;
        if (!descriptor) {
          setUploading(attachment.id);
          descriptor = await gateway.uploadMedia(attachment.file, signal);
          signal.throwIfAborted();
          const next = currentAttachments.current.map((item) =>
            item.id === attachment.id ? { ...item, uploaded: descriptor } : item,
          );
          currentAttachments.current = next;
          setAttachments(next);
        }
        snippets.push(mediaMarkup(attachment.file, gateway.fileUrl(descriptor)));
      }
      signal.throwIfAborted();
      setUploading(null);
      verifyAudience(input.recipients);
      await onSubmit(
        [input.text, ...snippets].filter(Boolean).join('\n\n'),
        input.recipients?.map((person) => person.id),
      );
    },
  );
  const pending = form.formState.isSubmitting || send.isPending || readingClipboard;
  useEffect(() => {
    onBusyChange?.(pending);
    return () => onBusyChange?.(false);
  }, [pending, onBusyChange]);
  const dirty = form.formState.isDirty || !!attachments.length;
  const guard = useUnsavedChanges(dirty && !pending);
  useImperativeHandle(ref, () => ({ confirmDiscard: guard.confirmDiscard }), [
    guard.confirmDiscard,
  ]);

  function addFiles(files: File[]) {
    if (pending || lifetime.current.signal.aborted) return;
    const next = [...currentAttachments.current];
    const errors: string[] = [];
    for (const file of files) {
      try {
        const media = mediaFile(file);
        if (next.length >= maxAttachments)
          throw new Error(`Add up to ${maxAttachments} files per post.`);
        const url = URL.createObjectURL(media);
        previewUrls.current.add(url);
        next.push({ id: ++nextId.current, file: media, preview: url });
      } catch (error) {
        errors.push(errorMessage(error));
      }
    }
    currentAttachments.current = next;
    setAttachments(next);
    const message = [...new Set(errors)].join(' ');
    setMediaError(message);
    if (message) toast.error(message, { id: mediaErrorToast });
    else toast.dismiss(mediaErrorToast);
    if (next.length) form.clearErrors('text');
  }

  function removeAttachment(attachment: Attachment) {
    URL.revokeObjectURL(attachment.preview);
    previewUrls.current.delete(attachment.preview);
    const next = currentAttachments.current.filter((item) => item.id !== attachment.id);
    currentAttachments.current = next;
    setAttachments(next);
  }

  return (
    <>
      <form
        className={`composer${compact ? ' composer-compact' : ''}`}
        noValidate
        onSubmit={form.handleSubmit(async ({ text, privatePost, recipients }) => {
          if (pending || blocked) return;
          setError('');
          try {
            await send.mutateAsync({
              text,
              files: currentAttachments.current,
              recipients: allowPrivate && privatePost ? recipients : undefined,
            });
            if (lifetime.current.signal.aborted) return;
            form.reset({ text: '', privatePost: false, recipients: [] });
            setPreview(false);
            previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
            previewUrls.current.clear();
            currentAttachments.current = [];
            setAttachments([]);
            setMediaError('');
          } catch (err) {
            if (!lifetime.current.signal.aborted) setError(errorMessage(err));
          } finally {
            if (!lifetime.current.signal.aborted) setUploading(null);
          }
        })}
      >
        <Field data-invalid={!!form.formState.errors.text}>
          <FieldLabel
            id={`${prefix}-label`}
            htmlFor={`${prefix}-text`}
            className={compact ? 'sr-only' : undefined}
          >
            {label}
          </FieldLabel>
          {preview ? (
            <div className="composer-preview">
              {privatePost && !!recipients.length && (
                <p className="recipient-mentions">
                  {recipients
                    .map(
                      (person) =>
                        '@' +
                        (friends.data?.find((friend) => friend.id === person.id)?.nickname ??
                          person.nickname),
                    )
                    .join(' ')}
                </p>
              )}
              <Markdown
                text={form.getValues('text') || 'Your preview will appear here.'}
                entities={entities}
              />
            </div>
          ) : (
            <Controller
              control={form.control}
              name="text"
              render={({ field, fieldState }) => (
                <MediaTextEditor
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  ref={field.ref}
                  onFiles={addFiles}
                  disabled={pending}
                  id={`${prefix}-text`}
                  labelledBy={`${prefix}-label`}
                  describedBy={`${prefix}-error ${prefix}-media-help`}
                  invalid={fieldState.invalid}
                  compact={compact}
                />
              )}
            />
          )}
          <FieldError id={`${prefix}-error`} errors={[form.formState.errors.text]} />
        </Field>
        <p className="field-hint" id={`${prefix}-media-help`}>
          Photos, GIFs, video and audio · up to 5 MB each. Choose files or paste into the editor.
        </p>
        {allowPrivate && (
          <div className="composer-audience">
            <Toggle
              type="button"
              className="max-sm:min-h-11"
              pressed={privatePost}
              disabled={pending}
              variant="outline"
              size="lg"
              onPressedChange={(value) => {
                setError('');
                form.setValue('privatePost', value, { shouldDirty: true });
                if (!value) {
                  form.setValue('recipients', [], { shouldDirty: true });
                  form.clearErrors('recipients');
                }
              }}
            >
              <Lock aria-hidden="true" /> Private post
            </Toggle>
            {privatePost && (
              <Controller
                control={form.control}
                name="recipients"
                render={({ field, fieldState }) => (
                  <>
                    <PrivateRecipients
                      friends={friends.data ?? []}
                      loading={friends.isPending}
                      error={
                        friends.isError
                          ? 'Could not refresh friends. Retry to confirm your recipients.'
                          : null
                      }
                      retry={() => void friends.refetch()}
                      value={field.value}
                      onChange={(next) => {
                        field.onChange(next);
                        setError('');
                      }}
                      disabled={pending}
                    />
                    {missing && (
                      <FieldError>Remove unavailable recipients before posting.</FieldError>
                    )}
                    {!field.value.length && !fieldState.error && friends.isSuccess && (
                      <p className="field-hint">Choose at least one friend.</p>
                    )}
                    <FieldError errors={[fieldState.error]} />
                  </>
                )}
              />
            )}
          </div>
        )}
        <Input
          ref={picker}
          type="file"
          hidden
          aria-label="Choose media files"
          accept={mediaAccept}
          multiple
          disabled={pending}
          tabIndex={-1}
          onChange={(event) => {
            addFiles(Array.from(event.currentTarget.files ?? []));
            event.currentTarget.value = '';
          }}
        />
        {!!attachments.length && (
          <ul className="composer-attachments" aria-label="Attached media">
            {attachments.map((attachment) => (
              <li key={attachment.id} className="composer-attachment">
                {attachment.file.type.startsWith('image/') ? (
                  <img src={attachment.preview} alt={attachment.file.name} />
                ) : attachment.file.type.startsWith('video/') ? (
                  <video src={attachment.preview} controls playsInline preload="metadata" />
                ) : (
                  <audio src={attachment.preview} controls preload="metadata" />
                )}
                <div className="attachment-caption">
                  <div>
                    <span>{attachment.file.name}</span>
                    <span className="muted">
                      {(attachment.file.size / 1_000_000).toFixed(2)} MB ·{' '}
                      {uploading === attachment.id
                        ? 'Uploading…'
                        : attachment.uploaded
                          ? 'Uploaded'
                          : 'Ready'}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${attachment.file.name}`}
                    disabled={pending}
                    onClick={() => removeAttachment(attachment)}
                  >
                    <X />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {mediaError && (
          <div>
            <ErrorNotice message={mediaError} />
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => {
                setMediaError('');
                toast.dismiss(mediaErrorToast);
              }}
            >
              Dismiss media error
            </Button>
          </div>
        )}
        {error && <ErrorNotice message={error} />}
        <span className="sr-only" role="status">
          {uploading !== null
            ? 'Uploading media…'
            : pending
              ? 'Please wait…'
              : attachments.length
                ? `${attachments.length} files attached`
                : ''}
        </span>
        <div className="composer-toolbar">
          <div className="composer-media-actions">
            <Button
              type="button"
              variant="ghost"
              aria-label="Add media"
              disabled={pending}
              onClick={() => picker.current?.click()}
            >
              <Paperclip />
              Media
            </Button>
            {typeof navigator.clipboard?.read === 'function' && (
              <Button
                type="button"
                variant="ghost"
                aria-label="Paste media"
                disabled={pending}
                onClick={async () => {
                  const signal = lifetime.current.signal;
                  setReadingClipboard(true);
                  setMediaError('');
                  toast.dismiss(mediaErrorToast);
                  try {
                    const files = await readClipboardMedia();
                    signal.throwIfAborted();
                    addFiles(files);
                  } catch {
                    if (!signal.aborted) {
                      const message =
                        'Could not read media from the clipboard. Paste into the editor or choose a file.';
                      setMediaError(message);
                      toast.error(message, { id: mediaErrorToast });
                    }
                  } finally {
                    if (!signal.aborted) setReadingClipboard(false);
                  }
                }}
              >
                <ClipboardPaste />
                Paste
              </Button>
            )}
          </div>
          <div className="form-actions">
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => setPreview((v) => !v)}
            >
              {preview ? 'Editor' : 'Preview'}
            </Button>
            {onCancel && (
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => guard.confirmDiscard(onCancel)}
              >
                Cancel
              </Button>
            )}
            <Button type="submit" disabled={pending || blocked}>
              {uploading !== null
                ? 'Uploading…'
                : pending
                  ? 'Sending…'
                  : privatePost
                    ? 'Post privately'
                    : submitLabel}
            </Button>
          </div>
        </div>
      </form>
      {guard.confirmation}
    </>
  );
}
