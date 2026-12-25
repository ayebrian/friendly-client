import type { Element, ElementContent, Root } from 'hast';

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
]);
const YOUTUBE_PATH = /^\/(?:shorts|live|embed)\/([^/]+)\/?$/;
const SHORT_PATH = /^\/([^/]+)\/?$/;
const VIDEO_ID = /^[A-Za-z0-9_-]{1,64}$/;

export interface ParsedYouTube {
  videoId: string;
}

export function parseYouTube(raw: string): ParsedYouTube | undefined {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return undefined;
  const host = url.hostname.toLowerCase();
  let candidate: string | null | undefined;
  if (YOUTUBE_HOSTS.has(host)) {
    if (url.pathname === '/watch' || url.pathname === '/watch/') {
      candidate = url.searchParams.get('v');
    } else {
      candidate = YOUTUBE_PATH.exec(url.pathname)?.[1];
    }
  } else if (host === 'youtu.be') {
    candidate = SHORT_PATH.exec(url.pathname)?.[1];
  }
  if (!candidate || !VIDEO_ID.test(candidate)) return undefined;
  return { videoId: candidate };
}

function singleYouTubeLink(children: ElementContent[]): ParsedYouTube | undefined {
  const meaningful = children.filter(
    (child) => !(child.type === 'text' && child.value.trim() === ''),
  );
  if (meaningful.length !== 1) return undefined;
  const only = meaningful[0];
  if (only.type !== 'element' || only.tagName !== 'a') return undefined;
  const href = only.properties.href;
  if (typeof href !== 'string') return undefined;
  return parseYouTube(href);
}

/**
 * Replaces standalone YouTube link paragraphs with a marker element rendered by YouTubeEmbed.
 * Must run after rehypeSanitize so raw <iframe> HTML in posts stays blocked.
 */
export function rehypeYouTube() {
  return (tree: Root) => {
    function visit(parent: Root | Element) {
      for (let index = 0; index < parent.children.length; index++) {
        const node = parent.children[index];
        if (node.type !== 'element') continue;
        if (node.tagName === 'p') {
          const youtube = singleYouTubeLink(node.children);
          if (youtube) {
            parent.children[index] = {
              type: 'element',
              tagName: 'div',
              properties: { 'data-youtube-id': youtube.videoId },
              children: [],
            };
            continue;
          }
        }
        visit(node);
      }
    }
    visit(tree);
  };
}
