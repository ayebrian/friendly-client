import { describe, expect, it, vi } from 'vitest';
import { createFriendlyGateway } from './friendly-gateway';
import type { RichEntities } from '../domain/models';

const instant = '2026-11-28T12:00:00Z';
const owner = {
  id: 2,
  accessHash: 'user/hash',
  nickname: 'Author',
  description: '',
  interests: [],
};
const entities: RichEntities = { '0': { type: 'mention', user: owner } };
const post = {
  type: 'plain',
  id: 10,
  accessHash: 'post-hash',
  instant,
  owner,
  edited: false,
  rich: { markdown: 'Hello ![](friendly://entity?id=0)', entities },
};
const json = (body: unknown) => new Response(JSON.stringify(body));

describe('Friendly 2026.4.1 Rich Text protocol', () => {
  it('allows the exact Markdown limit and rejects excess post, reply, edit and private content before sending', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => json(post));
    const gateway = createFriendlyGateway({ baseUrl: '/api', fetcher });
    const full = '🙌'.repeat(5120);
    await gateway.publish(full);
    await expect(gateway.publish(full + 'a')).rejects.toMatchObject({ status: 400 });
    await expect(gateway.publish(full + 'a', post)).rejects.toMatchObject({ status: 400 });
    await expect(gateway.editPost(10, full + 'a')).rejects.toMatchObject({ status: 400 });
    await expect(gateway.publish(full, undefined, undefined, [2])).rejects.toMatchObject({
      status: 400,
    });
    const recipients = Array.from({ length: 12 }, (_, index) => index + 1);
    const remaining = 10_240 - gateway.postOverhead(recipients.length, 0);
    await gateway.publish('x'.repeat(remaining), undefined, undefined, recipients);
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body)).rich.markdown).toHaveLength(10_240);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('reads rich posts throughout the feed, thread, paginated replies and both reply notifications', async () => {
    const fetcher = vi.fn<typeof fetch>(async (url) => {
      switch (String(url)) {
        case '/api/community/list':
          return json({ data: [post], nextId: 'next' });
        case '/api/community/2/10/post-hash':
          return json({
            post,
            upstream: [post],
            replies: { data: [{ type: 'single', post }], nextId: 'next' },
          });
        case '/api/community/10/post-hash/replies2/next':
          return json({
            data: [
              {
                type: 'thread',
                thread: [post, { type: 'deleted', id: 11, accessHash: 'gone', instant }],
              },
            ],
            nextId: null,
          });
        case '/api/activity/list':
          return json({
            data: [
              { type: 'new_reply', id: 1, instant, isRead: false, post },
              {
                type: 'indirect_replies',
                id: 2,
                instant,
                isRead: false,
                post,
                commonDenominator: post,
              },
            ],
            nextId: null,
          });
        default:
          throw new Error(String(url));
      }
    });
    const gateway = createFriendlyGateway({ baseUrl: '/api', fetcher });
    expect((await gateway.posts(null)).items[0]).toMatchObject({
      text: post.rich.markdown,
      entities,
    });
    const thread = await gateway.thread(10, 'post-hash');
    for (const mapped of [thread.post, ...thread.upstream, ...thread.replies[0].posts])
      expect(mapped).toMatchObject({ text: post.rich.markdown, entities });
    const replies = await gateway.replies(10, 'post-hash', 'next');
    expect(replies.items[0].posts[0]).toMatchObject({ entities });
    expect(replies.items[0].posts[1].deleted).toBe(true);
    expect((await gateway.activityPage(null)).items).toMatchObject([
      { kind: 'reply', post: { entities } },
      { kind: 'indirectReplies', post: { entities }, commonDenominator: { entities } },
    ]);
  });

  it('uses rich bodies and the nested reply descriptor; accepts the new full-post response', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => json(post));
    const gateway = createFriendlyGateway({ baseUrl: '/api', fetcher });
    const replyTo = { id: 4, accessHash: 'reply-hash' };
    await expect(gateway.publish('New post')).resolves.toEqual({ id: 10, accessHash: 'post-hash' });
    await gateway.publish('Reply', replyTo);
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
      rich: { markdown: 'New post', entities: {} },
    });
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({
      rich: { markdown: 'Reply', entities: {} },
      replyTo: { post: replyTo, continueThread: false },
    });
  });

  it('preserves mention payloads when editing and drops only references removed from the markdown', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => new Response(null, { status: 204 }));
    const gateway = createFriendlyGateway({ baseUrl: '/api', fetcher });
    const markdown = 'Edited <friendly-entity id="0"></friendly-entity>';
    await gateway.editPost(10, markdown, undefined, { ...entities, '1': { type: 'unknown' } });
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
      rich: {
        value: {
          markdown,
          entities: { '0': { type: 'mention', userId: 2 } },
        },
      },
    });
    await gateway.editPost(10, 'Mention removed', undefined, entities);
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({
      rich: {
        value: {
          markdown: 'Mention removed',
          entities: {},
        },
      },
    });
  });

  it('keeps new entity types readable and prevents unsupported references from being lost during editing', async () => {
    const unknownPost = {
      ...post,
      rich: { markdown: '![](friendly://entity?id=5)', entities: { '5': { type: 'future' } } },
    };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => json({ data: [unknownPost], nextId: null }));
    const gateway = createFriendlyGateway({ baseUrl: '/api', fetcher });
    const mapped = (await gateway.posts(null)).items[0];
    expect(mapped.entities).toEqual({ '5': { type: 'unknown' } });
    await expect(
      gateway.editPost(10, mapped.text, undefined, mapped.entities),
    ).rejects.toMatchObject({ status: 400 });
    await expect(gateway.publish('Missing ![](friendly://entity?id=0)')).rejects.toMatchObject({
      status: 400,
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('rejects malformed Rich payloads while retaining old string posts', async () => {
    const { rich: _rich, ...oldPost } = post;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json({ data: [{ ...oldPost, text: 'Old post' }], nextId: null }))
      .mockResolvedValueOnce(
        json({ data: [{ ...post, rich: { markdown: 42, entities: {} } }], nextId: null }),
      );
    const gateway = createFriendlyGateway({ baseUrl: '/api', fetcher });
    expect((await gateway.posts(null)).items[0].text).toBe('Old post');
    await expect(gateway.posts(null)).rejects.toMatchObject({ status: 502 });
  });
});
