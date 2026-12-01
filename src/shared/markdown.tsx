import ReactMarkdown, { defaultUrlTransform, type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkBreaks from 'remark-breaks';
import remarkGemoji from 'remark-gemoji';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import { MediaContent } from './media-content';
import { Link } from 'react-router';
import type { RichEntities } from '../domain/models';
import { rehypeRichEntities } from './rich-text';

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

// Quotes remain text: no nested links, image dialogs or media downloads.
export function MarkdownExcerpt({ text, entities }: { text: string; entities?: RichEntities }) {
  return (
    <div className="reply-excerpt">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkBreaks, remarkGemoji]}
        rehypePlugins={[
          rehypeRaw,
          [rehypeRichEntities, { entities }],
          [rehypeSanitize, sanitizeSchema],
        ]}
        components={{
          a: ({ children }) => <span>{children}</span>,
          img: ({ alt }) => <span>[Image{alt ? `: ${alt}` : ''}]</span>,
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
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    ),
  img: ({ src, alt }) => <MediaContent key={src} src={src} alt={alt} kind="image" />,
  audio: ({ src }) => <MediaContent key={src} src={src} kind="audio" />,
  video: ({ src }) => <MediaContent key={src} src={src} kind="video" />,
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
        ]}
        components={markdownComponents}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
