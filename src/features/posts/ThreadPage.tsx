import { PageHeader } from '../../shared/page-header';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useParams } from 'react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Post } from '../../domain/models';
import { useRuntime } from '../../shared/runtime';
import { useOperation } from '../../shared/use-operation';
import { ErrorNotice } from '../../shared/feedback';
import { Button } from '../../shared/ui/button';
import { errorMessage } from '../../shared/errors';
import { PostCard } from './PostCard';
import { PostComposer } from './PostComposer';
import { ReplyReference } from './ReplyReference';
import { PostListSkeleton } from './PostListSkeleton';

export function ThreadPage() {
  const { id, hash } = useParams();
  return <Thread key={`${id}/${hash}`} />;
}

function Thread() {
  const { gateway } = useRuntime();
  const client = useQueryClient();
  const { id, hash } = useParams();
  const state = useLocation().state as { accessHash?: string; reply?: boolean } | null;
  const accessHash = hash || state?.accessHash || '';
  const postId = Number(id);
  const valid = Number.isSafeInteger(postId) && postId >= 0 && !!accessHash;
  const [editor, setEditor] = useState<{ mode: 'reply' | 'edit'; post: Post } | null>(null);
  const [composerBusy, setComposerBusy] = useState(false);
  const editorDirty = useRef(false);
  const editorElement = useRef<HTMLDivElement>(null);
  const handleDirtyChange = useCallback((dirty: boolean) => {
    editorDirty.current = dirty;
  }, []);
  // A Reply click from the feed arrives with this flag; open the editor once.
  const [autoReply] = useState(() => !!state?.reply);
  const autoReplyDone = useRef(!autoReply);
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
    if (editorDirty.current && !window.confirm('Switch editors and discard your draft?')) return;
    setEditor(next);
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
  useEffect(() => {
    if (autoReplyDone.current || !main?.post || editor) return;
    autoReplyDone.current = true;
    openEditor({ mode: 'reply', post: main.post });
  }, [main, editor]);
  const rootPostId = (main?.upstream[0] ?? main?.post)?.id;
  const branches = [
    ...new Map(
      query.data?.pages.flatMap((p) => p.replies).map((branch) => [branch.posts[0].id, branch]) ??
        [],
    ).values(),
  ];
  const card = (post: Post, isMain = false, replyTo?: Post) => (
    <PostCard
      key={post.id}
      post={post}
      anchorId={`post-${post.id}`}
      replyTargetId={replyTo ? `post-${replyTo.id}` : undefined}
      main={isMain}
      openThread={!isMain}
      beforeOpen={() =>
        !editorDirty.current || window.confirm('Open another thread and discard your draft?')
      }
      busy={operation.isPending || composerBusy}
      replyTo={replyTo?.id === rootPostId ? undefined : replyTo}
      onReply={() => openEditor({ mode: 'reply', post })}
      onEdit={() => openEditor({ mode: 'edit', post })}
      onDelete={async () => {
        await operation.mutateAsync({ mode: 'delete', post });
        setEditor(null);
        await refresh();
      }}
    />
  );
  return (
    <section className="page-content thread-page">
      <PageHeader backTo="/community" backLabel="Back to feed">
        <h1>Thread</h1>
      </PageHeader>
      {!valid ? (
        <ErrorNotice message="This link is missing an access key. Open the thread from your feed or notifications." />
      ) : (
        <>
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
                {editor && (
                  <div className="thread-editor" id="thread-editor" ref={editorElement}>
                    {editor.mode === 'reply' && (
                      <ReplyReference post={editor.post} targetId={`post-${editor.post.id}`} />
                    )}
                    <PostComposer
                      key={`${editor.mode}-${editor.post.id}`}
                      initial={editor.mode === 'edit' ? editor.post.text : ''}
                      entities={editor.mode === 'edit' ? editor.post.entities : undefined}
                      label={
                        editor.mode === 'edit'
                          ? 'Edit post'
                          : `Reply to ${editor.post.owner.nickname}`
                      }
                      submitLabel={editor.mode === 'edit' ? 'Save' : 'Send reply'}
                      onDirtyChange={handleDirtyChange}
                      onBusyChange={setComposerBusy}
                      onCancel={() => setEditor(null)}
                      onSubmit={async (text) => {
                        await operation.mutateAsync({ ...editor, text });
                        setEditor(null);
                        await refresh();
                      }}
                    />
                  </div>
                )}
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
