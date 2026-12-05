import { describe, expect, it } from 'vitest';
import { richTextExcerpt } from './rich-text';

describe('readable Rich Text notification excerpts', () => {
  it.each([
    ['Hello<br>World', 'Hello World'],
    ['Hello<br />World', 'Hello World'],
    ['Hello  \nWorld', 'Hello World'],
    ['<p>Hello</p><p>World</p>', 'Hello World'],
    ['<ul><li>Hello</li><li>World</li></ul>', 'Hello World'],
    ['<table><tr><td>Hello</td><td>World</td></tr></table>', 'Hello World'],
    ['**Hello** *World*', 'Hello World'],
  ])('preserves word boundaries in %s', (markdown, expected) => {
    expect(richTextExcerpt(markdown)).toBe(expected);
  });

  it('keeps inline formatting within a word joined', () => {
    expect(richTextExcerpt('Hel**lo**World')).toBe('HelloWorld');
  });
});
