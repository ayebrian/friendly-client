import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent,
  type Ref,
} from 'react';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import type { FileDescriptor, RichEntities } from '../../domain/models';
import { maxPostLength } from '../../domain/limits';
import { ApiError } from '../../shared/errors';
import { CharacterCount } from '../../shared/character-count';
import { draftFields, openPostDraft } from '../../shared/post-drafts';
import { DraftStatus } from './DraftStatus';
import { useDraftSave } from './use-draft-save';
import { Button } from '../../shared/ui/button';
import { Input } from '../../shared/ui/input';
import { ComposerToolbar, mediaHelp } from './ComposerToolbar';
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
import { QuickReactions } from './QuickReactions';
import { usePrivateAudience, type Recipient } from './use-private-audience';

/** Ctrl+Enter, or Cmd+Enter on macOS. Plain Enter keeps inserting a line break. */
function isSubmitShortcut(event: KeyboardEvent<HTMLElement>) {
  return (
    event.key === 'Enter' &&
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey &&
    !event.nativeEvent.isComposing
  );
}

type Attachment = { id: number; file: File; preview: string; uploaded?: FileDescriptor };
const joinPost = (text: string, snippets: string[]) =>
  [text.trim() ? text : '', ...snippets].filter(Boolean).join('\n\n');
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
  replyToId,
  quickReactions,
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
  replyToId?: number;
  /** Replies send an emoji as the whole reply when nothing else is written; edits insert it. */
  quickReactions?: 'reply' | 'edit';
}) {
  const { gateway, userId } = useRuntime();
  // Edits of existing posts must never replace a new post or reply draft.
  const [draft] = useState(() => {
    const target = allowPrivate ? 'new' : replyToId;
    return target !== undefined ? openPostDraft(userId, target) : undefined;
  });
  const [restore, setRestore] = useState<'loading' | 'ready' | 'missing'>(
    draft?.initial?.mediaId ? 'loading' : 'ready',
  );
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

  useEffect(() => {
    if (!draft?.initial?.mediaId) return;
    const signal = lifetime.current.signal;
    void draft
      .restoreFiles()
      .then((files) => {
        if (signal.aborted) return;
        if (files.length > maxAttachments) throw new Error('Too many files');
        const restored = files.map(mediaFile).map(createAttachment);
        currentAttachments.current = restored;
        setAttachments(restored);
        setRestore('ready');
      })
      .catch(() => {
        if (!signal.aborted) setRestore('missing');
      });
  }, [draft, lifetime]);

  const schema = draftFields
    .extend({
      text: z
        .string()
        // Whitespace can carry Markdown meaning (indented code and hard line breaks).
        // Only normalize an entirely blank caption, including media-only drafts.
        .transform((text) => (text.trim() ? text : ''))
        .refine(
          (text) => !!text || !!currentAttachments.current.length,
          'Write a few words or add media first.',
        ),
    })
    .refine(({ privatePost, recipients }) => !privatePost || recipients.length > 0, {
      path: ['recipients'],
      message: 'Choose at least one friend.',
    });
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      text: draft?.initial?.text ?? initial,
      privatePost: draft?.initial?.privatePost ?? false,
      recipients: draft?.initial?.recipients ?? [],
    },
  });
  const privatePost = allowPrivate && form.watch('privatePost');
  const recipients = form.watch('recipients');
  const text = form.watch('text');
  const saved = useDraftSave(
    draft,
    { text, privatePost, recipients },
    attachments,
    restore !== 'ready',
  );
  const pendingUploads = attachments.filter((item) => !item.uploaded).length;
  const markup = attachments.map(({ file, uploaded }) =>
    mediaMarkup(file, uploaded ? gateway.fileUrl(uploaded) : null),
  );
  const remaining =
    maxPostLength -
    joinPost(text, markup).length -
    gateway.postOverhead(privatePost ? recipients.length : 0, pendingUploads);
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
      const markdown = joinPost(input.text, snippets);
      if (markdown.length + gateway.postOverhead(input.recipients?.length ?? 0, 0) > maxPostLength)
        throw new ApiError(
          400,
          'The media link made this post too long. Shorten it and try again.',
        );
      await onSubmit(
        markdown,
        input.recipients?.map((person) => person.id),
      );
      draft?.clear();
    },
  );
  const pending =
    form.formState.isSubmitting || send.isPending || readingClipboard || restore === 'loading';
  useEffect(() => {
    onBusyChange?.(pending);
    return () => onBusyChange?.(false);
  }, [pending, onBusyChange]);
  const submitBlocked = blocked || (pendingUploads === 0 && remaining < 0) || restore !== 'ready';
  const dirty = form.formState.isDirty || !!attachments.length;
  const guard = useUnsavedChanges(
    dirty && !pending,
    draft && {
      // No status means nothing is left to save, for example after clearing the text.
      saved: saved === 'saved' || saved === null,
      discard: draft.clear,
    },
  );
  useImperativeHandle(ref, () => ({ confirmDiscard: guard.confirmDiscard }), [
    guard.confirmDiscard,
  ]);

  async function submit({
    text,
    privatePost,
    recipients,
  }: {
    text: string;
    privatePost: boolean;
    recipients: Recipient[];
  }) {
    if (pending || submitBlocked) return;
    setError('');
    try {
      await send.mutateAsync({
        text,
        files: currentAttachments.current,
        recipients: allowPrivate && privatePost ? recipients : undefined,
      });
      if (lifetime.current.signal.aborted) return;
      resetComposer();
    } catch (err) {
      if (!lifetime.current.signal.aborted) setError(errorMessage(err));
    } finally {
      if (!lifetime.current.signal.aborted) setUploading(null);
    }
  }

  // Like the official web client: an empty reply becomes the emoji itself, a reaction.
  const reactionSends = quickReactions === 'reply' && !text.trim() && !attachments.length;
  function pickReaction(emoji: string) {
    if (pending) return;
    if (reactionSends) {
      void submit({ text: emoji, privatePost: false, recipients: [] });
      return;
    }
    const editor = document.getElementById(`${prefix}-text`);
    const selection = window.getSelection();
    if (
      editor &&
      selection?.rangeCount &&
      editor.contains(selection.anchorNode) &&
      document.execCommand?.('insertText', false, emoji)
    )
      return;
    form.setValue('text', form.getValues('text') + emoji, { shouldDirty: true });
    form.clearErrors('text');
  }

  function createAttachment(file: File): Attachment {
    const preview = URL.createObjectURL(file);
    previewUrls.current.add(preview);
    return { id: ++nextId.current, file, preview };
  }

  function addFiles(files: File[]) {
    if (pending || lifetime.current.signal.aborted) return;
    const next = [...currentAttachments.current];
    const errors: string[] = [];
    for (const file of files) {
      try {
        const media = mediaFile(file);
        if (next.length >= maxAttachments)
          throw new Error(`Add up to ${maxAttachments} files per post.`);
        next.push(createAttachment(media));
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
    if (next.length) {
      form.clearErrors('text');
      setRestore('ready');
    }
  }

  function removeAttachment(attachment: Attachment) {
    URL.revokeObjectURL(attachment.preview);
    previewUrls.current.delete(attachment.preview);
    const next = currentAttachments.current.filter((item) => item.id !== attachment.id);
    currentAttachments.current = next;
    setAttachments(next);
  }

  function resetComposer() {
    form.reset({ text: '', privatePost: false, recipients: [] });
    setPreview(false);
    previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
    previewUrls.current.clear();
    currentAttachments.current = [];
    setAttachments([]);
    setMediaError('');
    setError('');
    setRestore('ready');
  }

  return (
    <>
      <form
        className={`composer${compact ? ' composer-compact' : ''}`}
        noValidate
        onKeyDown={(event) => {
          if (!isSubmitShortcut(event)) return;
          // Portaled menus bubble through React but are not part of this form.
          if (!event.currentTarget.contains(event.target as Node)) return;
          // Never turn the shortcut into a line break, even while sending is blocked.
          event.preventDefault();
          if (!pending && !submitBlocked) event.currentTarget.requestSubmit();
        }}
        onSubmit={form.handleSubmit(submit)}
      >
        <Field data-invalid={!!form.formState.errors.text || remaining < 0}>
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
              <Markdown text={text || 'Your preview will appear here.'} entities={entities} />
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
                  describedBy={`${prefix}-error ${prefix}-media-help ${prefix}-count`}
                  invalid={fieldState.invalid || (pendingUploads === 0 && remaining < 0)}
                  compact={compact}
                />
              )}
            />
          )}
          <FieldError id={`${prefix}-error`} errors={[form.formState.errors.text]} />
          <CharacterCount
            id={`${prefix}-count`}
            remaining={remaining}
            estimated={pendingUploads > 0}
          />
        </Field>
        <span className="sr-only" id={`${prefix}-media-help`}>
          {mediaHelp} Choose files or paste into the editor.
        </span>
        {privatePost && (
          <div className="composer-audience">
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
        {restore === 'missing' && (
          <div>
            <ErrorNotice message="Draft attachments could not be restored. Choose your files again or remove the missing attachments." />
            <Button type="button" variant="link" onClick={() => setRestore('ready')}>
              Remove missing attachments
            </Button>
          </div>
        )}
        <span className="sr-only" role="status">
          {uploading !== null
            ? 'Uploading media…'
            : pending
              ? 'Please wait…'
              : attachments.length
                ? `${attachments.length} files attached`
                : ''}
        </span>
        <ComposerToolbar
          pending={pending}
          uploading={uploading !== null}
          blocked={submitBlocked}
          privatePost={privatePost}
          submitLabel={submitLabel}
          preview={preview}
          togglePreview={() => setPreview((v) => !v)}
          onCancel={onCancel ? () => guard.confirmDiscard(onCancel) : undefined}
          addMedia={() => picker.current?.click()}
          onPrivateChange={
            allowPrivate
              ? (value) => {
                  setError('');
                  form.setValue('privatePost', value, { shouldDirty: true });
                  if (!value) {
                    form.setValue('recipients', [], { shouldDirty: true });
                    form.clearErrors('recipients');
                  }
                }
              : undefined
          }
          pasteMedia={async () => {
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
        />
        {quickReactions && (
          <QuickReactions
            action={reactionSends ? 'send' : 'insert'}
            disabled={pending || restore !== 'ready'}
            onPick={pickReaction}
          />
        )}
        {saved && <DraftStatus saved={saved} pending={pending} onDiscard={resetComposer} />}
      </form>
      {guard.confirmation}
    </>
  );
}
