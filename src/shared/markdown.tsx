import ReactMarkdown, { defaultUrlTransform, type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkBreaks from 'remark-breaks';
import remarkGemoji from 'remark-gemoji';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import type { Element, Root } from 'hast';
import { ImageThumbnail, MediaContent } from './media-content';
import { Link } from 'react-router';
import { ArrowUpRight } from 'lucide-react';
import type { Post, RichEntities } from '../domain/models';
import { rehypeRichEntities } from './rich-text';
import { rehypeYouTube } from './youtube';
import { YouTubeEmbed } from './youtube-embed';

const sanitizeSchema = {
  ...defaultSchema,
  // source/srcset must not bypass the consent gate on img/video/audio.
  tagNames: [
    ...(defaultSchema.tagNames ?? []).filter((tag) => !['picture', 'source'].includes(tag)),
    'audio',
    'video',
  ],
  attributes: {
    ...defaultSchema.attributes,
    audio: ['src', 'controls'],
    video: ['src', 'controls', 'playsInline'],
  },
  protocols: { ...defaultSchema.protocols, src: [...(defaultSchema.protocols?.src ?? []), 'blob'] },
};

/** Place the first real image beside the excerpt, outside its two-line clamp. */
function rehypeQuoteThumbnail() {
  return (tree: Root) => {
    let photo: Element | undefined;
    function moveImages(parent: Root | Element) {
      for (let index = 0; index < parent.children.length; index++) {
        const node = parent.children[index];
        if (node.type !== 'element') continue;
        if (node.tagName === 'img') {
          if (!photo && typeof node.properties.src === 'string' && node.properties.src)
            photo = node;
          parent.children.splice(index--, 1);
        } else {
          moveImages(node);
        }
      }
    }
    moveImages(tree);
    tree.children = [
      {
        type: 'element',
        tagName: 'div',
        properties: { className: ['reply-excerpt'] },
        children: tree.children.filter((node) => node.type !== 'doctype'),
      },
    ];
    if (photo) tree.children.push(photo);
  };
}

// Flatten interactive content so the surrounding reply link remains the single target.
export function MarkdownExcerpt({ text, entities }: { text: string; entities?: RichEntities }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkBreaks, remarkGemoji]}
      rehypePlugins={[
        rehypeRaw,
        [rehypeRichEntities, { entities }],
        [rehypeSanitize, sanitizeSchema],
        rehypeQuoteThumbnail,
      ]}
      components={{
        a: ({ children }) => <span>{children}</span>,
        img: ({ src, alt }) => <ImageThumbnail src={src} alt={alt} />,
        audio: () => <span>[Audio]</span>,
        video: () => <span>[Video]</span>,
        input: () => null,
        details: ({ children }) => <div>{children}</div>,
        summary: ({ children }) => <span>{children}</span>,
        hr: () => <span> · </span>,
      }}
    >
      {text}
    </ReactMarkdown>
  );
}

/** A post's first lines with its first photo, for previews that are not the post itself. */
export function PostExcerpt({ post, className }: { post: Post; className?: string }) {
  return (
    <div className={['post-excerpt', className].filter(Boolean).join(' ')}>
      {post.deleted ? (
        <div className="reply-excerpt">Post deleted</div>
      ) : (
        <MarkdownExcerpt text={post.text} entities={post.entities} />
      )}
    </div>
  );
}

// Stable renderer identities preserve a media approval across ordinary query refreshes.
const markdownComponents: Components = {
  h1: 'h2',
  a: ({ href, children }) =>
    href?.startsWith('/people/') ? (
      <Link to={href}>{children}</Link>
    ) : (
      <a href={href} target="_blank" rel="noopener noreferrer" className="link-out">
        {children}
        <ArrowUpRight className="link-out-icon" aria-hidden="true" />
      </a>
    ),
  img: ({ src, alt }) => <MediaContent key={src} src={src} alt={alt} kind="image" />,
  audio: ({ src }) => <MediaContent key={src} src={src} kind="audio" />,
  video: ({ src }) => <MediaContent key={src} src={src} kind="video" />,
  details: ({ node: _node, children, ...props }) => (
    <details {...props} onClick={(event) => event.stopPropagation()}>
      {children}
    </details>
  ),
  div: ({ node: _node, ...props }) => {
    const youtubeId = (props as Record<string, unknown>)['data-youtube-id'];
    if (typeof youtubeId === 'string' && youtubeId)
      return <YouTubeEmbed key={youtubeId} videoId={youtubeId} />;
    return <div {...props} />;
  },
};

export function Markdown({
  text,
  entities,
  compact = false,
}: {
  text: string;
  entities?: RichEntities;
  compact?: boolean;
}) {
  return (
    <div className={`markdown${compact ? ' markdown-compact' : ''}`}>
      <ReactMarkdown
        urlTransform={(url) => {
          if (url.startsWith('blob:')) {
            try {
              return new URL(url).origin === window.location.origin ? url : '';
            } catch {
              return '';
            }
          }
          return defaultUrlTransform(url);
        }}
        remarkPlugins={[remarkGfm, remarkBreaks, remarkGemoji]}
        rehypePlugins={[
          rehypeRaw,
          [rehypeRichEntities, { entities }],
          [rehypeSanitize, sanitizeSchema],
          rehypeYouTube,
        ]}
        components={markdownComponents}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
