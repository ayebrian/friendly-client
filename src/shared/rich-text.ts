import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import rehypeRaw from 'rehype-raw';
import type { RichEntities } from '../domain/models';
import { personPath } from './links';

interface Node {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: Node[];
}

const parser = unified()
  .use(remarkParse)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypeRaw);
const textNode = (value: string): Node => ({ type: 'text', value });
const excerptBoundaries = new Set([
  'br',
  'hr',
  'p',
  'div',
  'blockquote',
  'pre',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'dl',
  'dt',
  'dd',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'td',
  'th',
  'section',
  'article',
  'figure',
  'figcaption',
]);

/** Work on parsed nodes so examples in code and ordinary URLs stay literal. */
function references(
  tree: Node,
  replace: (id: string, insideLink: boolean) => Node,
  insideLink = false,
) {
  if (tree.tagName === 'code' || tree.tagName === 'pre' || !tree.children) return;
  const linked = insideLink || tree.tagName === 'a';
  tree.children = tree.children.flatMap((node): Node[] => {
    if (node.tagName === 'img') {
      const id = /^friendly:\/\/entity\?id=(\d+)$/.exec(String(node.properties?.src))?.[1];
      if (id) return [replace(id, linked)];
    }
    if (node.tagName === 'friendly-entity' || node.tagName === 'friendly.entity') {
      const id = String(node.properties?.id);
      return [/^\d+$/.test(id) ? replace(id, linked) : textNode('[Mention unavailable]')];
    }
    // The dot spelling from the changelog is text in CommonMark, not an HTML tag.
    if (node.type === 'text' && node.value) {
      const result: Node[] = [];
      let end = 0;
      for (const match of node.value.matchAll(
        /<friendly\.entity\s+id="(\d+)"\s*>\s*<\/friendly\.entity>/g,
      )) {
        result.push(textNode(node.value.slice(end, match.index)), replace(match[1], linked));
        end = match.index + match[0].length;
      }
      if (end) return [...result, textNode(node.value.slice(end))];
    }
    references(node, replace, linked);
    return [node];
  });
}

function mention(id: string, entities: RichEntities, insideLink: boolean): Node {
  const entity = entities[id];
  if (!entity) return textNode('[Mention unavailable]');
  if (entity.type !== 'mention') return textNode('[Unsupported content]');
  const name = textNode(`@${entity.user.nickname}`);
  return entity.user.accessHash && !insideLink
    ? {
        type: 'element',
        tagName: 'a',
        properties: { href: personPath(entity.user) },
        children: [name],
      }
    : name;
}

/** Resolve references before sanitizing; user names are text nodes, never HTML. */
export function rehypeRichEntities({ entities = {} }: { entities?: RichEntities } = {}) {
  return (tree: Node) => references(tree, (id, linked) => mention(id, entities, linked));
}

export function richEntityIds(markdown: string): Set<string> {
  const ids = new Set<string>();
  const tree = parser.runSync(parser.parse(markdown));
  references(tree, (id) => {
    ids.add(id);
    return textNode('');
  });
  return ids;
}

export function richTextExcerpt(markdown: string, entities?: RichEntities): string {
  const tree = parser.runSync(parser.parse(markdown));
  references(tree, (id) => mention(id, entities ?? {}, true));
  const plain = (node: Node): string => {
    if (node.type === 'text') return node.value ?? '';
    if (node.tagName === 'img') return '[Image]';
    if (node.tagName === 'audio') return '[Audio]';
    if (node.tagName === 'video') return '[Video]';
    const content = (node.children ?? []).map(plain).join('');
    return node.tagName && excerptBoundaries.has(node.tagName) ? ` ${content} ` : content;
  };
  return plain(tree).replace(/\s+/g, ' ').trim();
}
