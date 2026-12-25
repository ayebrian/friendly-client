import { PageHeader } from '../../shared/page-header';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigationType, useParams } from 'react-router';
import { Fragment, useEffect, useRef, useState } from 'react';
import type { Post } from '../../domain/models';
import { useRuntime } from '../../shared/runtime';
import { replyDraftTimes } from '../../shared/post-drafts';
import { useOperation } from '../../shared/use-operation';
import { ErrorNotice } from '../../shared/feedback';
import { Button } from '../../shared/ui/button';
import { errorMessage } from '../../shared/errors';
import { PostCard } from './PostCard';
import { PostComposer, type PostComposerHandle } from './PostComposer';
import { ReplyReference } from './ReplyReference';
import { PostListSkeleton } from './PostListSkeleton';
import { usePostShare } from './use-post-share';
import { useThreadRead } from './use-thread-read';

export function ThreadPage() {
  const { id, hash } = useParams();
  return <Thread key={`${id}/${hash}`} />;
}

function Thread() {
  const { gateway, userId } = useRuntime();
  const client = useQueryClient();
  const share = usePostShare();
  const { id, hash } = useParams();
  const state = useLocation().state as {
    accessHash?: string;
    reply?: boolean;
    unreadId?: number;
  } | null;
  const navigation = useNavigationType();
  const accessHash = hash || state?.accessHash || '';
  const postId = Number(id);
  const valid = Number.isSafeInteger(postId) && postId >= 0 && !!accessHash;
  const [editor, setEditor] = useState<{ mode: 'reply' | 'edit'; post: Post } | null>(null);
  const [composerBusy, setComposerBusy] = useState(false);
  const editorElement = useRef<HTMLDivElement>(null);
  const composer = useRef<PostComposerHandle>(null);
  // A Reply click from the feed arrives with this flag; open the editor once.
  const [autoReply] = useState(() => !!state?.reply);
  const autoReplyDone = useRef(false);
  useEffect(() => {
    if (!editor) return;
    // Focus after the post menu has restored focus to its trigger.
    const frame = requestAnimationFrame(() => {
      editorElement.current
        ?.querySelector<HTMLElement>('[role="textbox"]')
        ?.focus({ preventScroll: true });
      editorElement.current?.scrollIntoView?.({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [editor]);
  function openEditor(next: NonNullable<typeof editor>) {
    if (editor?.mode === next.mode && editor.post.id === next.post.id) {
      editorElement.current?.querySelector<HTMLElement>('[role="textbox"]')?.focus();
      return;
    }
    if (composer.current) composer.current.confirmDiscard(() => setEditor(next));
    else setEditor(next);
  }
  const query = useInfiniteQuery({
    queryKey: ['thread', postId, accessHash],
    enabled: valid,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      if (pageParam === null) return gateway.thread(postId, accessHash, signal);
      const page = await gateway.replies(postId, accessHash, pageParam, signal);
      return { post: null, upstream: [], replies: page.items, nextCursor: page.nextCursor };
    },
    getNextPageParam: (last, _pages, _param, params) =>
      last.nextCursor && !params.includes(last.nextCursor) ? last.nextCursor : undefined,
  });
  const operation = useOperation(
    async (input: { mode: 'reply' | 'edit' | 'delete'; post: Post; text?: string }, signal) => {
      if (input.mode === 'delete') await gateway.deletePost(input.post.id, signal);
      else if (input.mode === 'edit')
        await gateway.editPost(input.post.id, input.text!, signal, input.post.entities);
      else
        await gateway.publish(
          input.text!,
          { id: input.post.id, accessHash: input.post.accessHash },
          signal,
        );
    },
  );
  const refresh = async () => {
    await Promise.all(
      ['thread', 'posts', 'activity'].map((key) => client.invalidateQueries({ queryKey: [key] })),
    );
  };
  const main = query.data?.pages[0];
  const unreadId = main?.post?.newUnreadId;
  const hasMarkers = unreadId != null || !!main?.upstream.some((post) => post.newUnreadId != null);
  const retryRead = useThreadRead(main?.post, hasMarkers);
  // The read endpoint covers the first page. Target a later reply only once the user loads it.
  const laterReply =
    unreadId == null
      ? undefined
      : query.data?.pages
          .slice(1)
          .flatMap((page) => page.replies)
          .flatMap((branch) => branch.posts)
          .find((reply) => reply.id === unreadId);
  const retryLater = useThreadRead(laterReply, true);
  useEffect(() => {
    if (autoReplyDone.current || !main?.post || editor) return;
    autoReplyDone.current = true;
    if (autoReply) {
      setEditor({ mode: 'reply', post: main.post });
    } else if (!state) {
      // Reopen the most recent loaded reply draft without overriding explicit navigation.
      const posts = [
        main.post,
        ...main.upstream,
        ...main.replies.flatMap((branch) => branch.posts),
      ];
      const times = replyDraftTimes(userId);
      const latest = posts
        .filter((post) => !post.deleted)
        .map((post) => ({ post, updated: times.get(post.id) ?? 0 }))
        .sort((a, b) => b.updated - a.updated)[0];
      if (latest?.updated) setEditor({ mode: 'reply', post: latest.post });
    }
  }, [main, editor, userId, state, autoReply]);
  const rootPostId = (main?.upstream[0] ?? main?.post)?.id;
  const branches = [
    ...new Map(
      query.data?.pages.flatMap((p) => p.replies).map((branch) => [branch.posts[0].id, branch]) ??
        [],
    ).values(),
  ];
  // Don't steal the editor's focus or override the browser's Back/Forward scroll restoration.
  const requested = navigation === 'PUSH' && !autoReply ? state?.unreadId : undefined;
  const target =
    requested != null &&
    branches.some((branch) => branch.posts.some((post) => post.id === requested))
      ? requested
      : undefined;
  const jumped = useRef(false);
  useEffect(() => {
    if (jumped.current || target == null || editor) return;
    const element = document.getElementById(`post-${target}`);
    if (!element) return;
    jumped.current = true;
    element.scrollIntoView?.({ block: 'center' });
    element.focus({ preventScroll: true });
  }, [target, editor]);
  const drafts = replyDraftTimes(userId);
  const card = (post: Post, isMain = false, replyTo?: Post) => {
    const activeEditor = editor?.post.id === post.id ? editor : null;
    const anchorId = `post-${post.id}`;
    function closeEditor() {
      setEditor(null);
      requestAnimationFrame(() => {
        document.getElementById(anchorId)?.focus({ preventScroll: true });
      });
    }
    return (
      <Fragment key={post.id}>
        <PostCard
          post={post}
          anchorId={anchorId}
          replyTargetId={replyTo ? `post-${replyTo.id}` : undefined}
          main={isMain}
          highlight={post.id === target}
          openThread={!isMain}
          busy={operation.isPending || composerBusy}
          replyTo={replyTo?.id === rootPostId ? undefined : replyTo}
          onReply={() => openEditor({ mode: 'reply', post })}
          hasReplyDraft={!activeEditor && drafts.has(post.id)}
          canShare={isMain && (main?.upstream.length ?? 0) === 0}
          shareBusy={share.isPending(post.id)}
          onToggleShare={() => void share.toggleShare(post)}
          onEdit={() => openEditor({ mode: 'edit', post })}
          onDelete={async () => {
            await operation.mutateAsync({ mode: 'delete', post });
            if (activeEditor) closeEditor();
            await refresh();
          }}
        />
        {activeEditor && (
          <div className="thread-editor" id="thread-editor" ref={editorElement}>
            {activeEditor.mode === 'reply' && <ReplyReference post={post} targetId={anchorId} />}
            <PostComposer
              key={activeEditor.mode}
              replyToId={activeEditor.mode === 'reply' ? post.id : undefined}
              quickReactions={activeEditor.mode}
              ref={composer}
              initial={activeEditor.mode === 'edit' ? activeEditor.post.text : ''}
              entities={activeEditor.mode === 'edit' ? activeEditor.post.entities : undefined}
              label={activeEditor.mode === 'edit' ? 'Edit post' : `Reply to ${post.owner.nickname}`}
              submitLabel={activeEditor.mode === 'edit' ? 'Save' : 'Send reply'}
              onBusyChange={setComposerBusy}
              onCancel={closeEditor}
              onSubmit={async (text) => {
                await operation.mutateAsync({ ...activeEditor, text });
                closeEditor();
                await refresh();
              }}
            />
          </div>
        )}
      </Fragment>
    );
  };
  return (
    <section className="page-content thread-page">
      <PageHeader backTo="/community" backLabel="Back to feed">
        <h1>Thread</h1>
      </PageHeader>
      {!valid ? (
        <ErrorNotice message="This link is missing an access key. Open the thread from your feed or notifications." />
      ) : (
        <>
          {(retryRead || retryLater) && (
            <ErrorNotice message="Couldn’t sync read status." onRetry={retryRead ?? retryLater} />
          )}
          {query.isError && (
            <ErrorNotice
              message={errorMessage(query.error)}
              onRetry={() =>
                void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())
              }
            />
          )}
          {query.isPending ? (
            <PostListSkeleton count={3} label="Loading conversation" />
          ) : (
            main?.post && (
              <>
                {!!main.upstream.length && (
                  <details className="upstream" open>
                    <summary>Earlier in the conversation</summary>
                    {main.upstream.map((post, index) =>
                      card(post, false, main.upstream[index - 1]),
                    )}
                  </details>
                )}
                {card(main.post, true, main.upstream.at(-1))}
                <h2 className="section-title">Replies</h2>
                {branches.length ? (
                  <div className="reply-branches">
                    {branches.map((branch) => (
                      <div key={branch.posts[0].id} className={`reply-branch ${branch.type}`}>
                        {branch.posts.map((post, index) =>
                          card(post, false, index ? branch.posts[index - 1] : main.post!),
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="muted">No replies yet. Start the conversation.</p>
                )}
                {query.isFetchingNextPage && (
                  <PostListSkeleton count={2} label="Loading more replies" />
                )}
                {query.hasNextPage && (
                  <Button
                    variant="outline"
                    className="load-more"
                    disabled={query.isFetching}
                    onClick={() => void query.fetchNextPage()}
                  >
                    {query.isFetchingNextPage ? 'Loading…' : 'More replies'}
                  </Button>
                )}
              </>
            )
          )}
        </>
      )}
    </section>
  );
}
