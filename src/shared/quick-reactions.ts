import { useCallback, useSyncExternalStore } from 'react';
import { z } from 'zod';
import { nameToEmoji } from 'gemoji';

/**
 * Friendly has no reactions API. A reply that is exactly one emoji works as a reaction:
 * the server does not notify thread subscribers about it (ActivityService.addIndirectReplies).
 * Each account keeps its own set in this browser only, as the API stores no preferences.
 */
export const defaultQuickReactions: readonly string[] = [
  '❤️',
  '🔥',
  '👍',
  '🤝',
  '😁',
  '🎉',
  '🤯',
  '👀',
  '🥰',
  '🥺',
  '😭',
  '😇',
  '💯',
  '✅',
  '🫡',
];
export const maxQuickReactions = 30;

const root = 'friendly.reactions.v1.';
const key = (userId: number) => `${root}${userId}`;
const pictographic = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u{20E3}/u;
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Splits text into user-perceived characters, so ZWJ families and flags stay whole. */
export function graphemes(text: string) {
  return Array.from(segmenter.segment(text.trim()), ({ segment }) => segment).filter((segment) =>
    segment.trim(),
  );
}

const shortcode = /:([a-z0-9_+-]+):/gi;
const bareName = /^[a-z0-9_+-]+$/i;

/**
 * Emoji typed into the set editor: the characters themselves or their names, `skull` or
 * `:skull:` as posts render them (remark-gemoji). `unknown` is the first name with no emoji.
 */
export function emojiInput(text: string): { emoji: string[]; unknown?: string } {
  let unknown: string | undefined;
  const named = (name: string, written: string) => {
    const emoji = nameToEmoji[name.toLowerCase()];
    if (!emoji) unknown ??= written;
    return emoji ?? written;
  };
  const words = text
    .replace(shortcode, (match, name: string) => ` ${named(name, match)} `)
    .split(/\s+/)
    .map((word) => (bareName.test(word) ? named(word, word) : word));
  return { emoji: graphemes(words.join(' ')), unknown };
}

export function isSingleEmoji(text: string) {
  const parts = graphemes(text);
  return parts.length === 1 && parts[0] === text && pictographic.test(text);
}

// Damaged entries are dropped one by one, so a single bad value keeps the rest of the set.
const storedSet = z
  .array(z.unknown())
  .transform((items) =>
    [
      ...new Set(
        items.filter((item): item is string => typeof item === 'string' && isSingleEmoji(item)),
      ),
    ].slice(0, maxQuickReactions),
  );

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab of the same account edits the set, or signs out and removes it.
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith(root)) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function read(userId: number) {
  try {
    return localStorage.getItem(key(userId));
  } catch {
    return null;
  }
}

const parsed = new Map<string, readonly string[]>();
function parse(raw: string | null): readonly string[] {
  if (raw === null) return defaultQuickReactions;
  let value = parsed.get(raw);
  if (!value) {
    try {
      value = storedSet.parse(JSON.parse(raw));
    } catch {
      value = defaultQuickReactions;
    }
    parsed.set(raw, value);
  }
  return value;
}

export function readQuickReactions(userId: number) {
  return parse(read(userId));
}

/** Returns false when this browser refuses to store it, for example in a private window. */
export function saveQuickReactions(userId: number, reactions: readonly string[]) {
  try {
    localStorage.setItem(key(userId), JSON.stringify(storedSet.parse(reactions)));
    return true;
  } catch {
    return false;
  } finally {
    notify();
  }
}

export function useQuickReactions(userId: number) {
  const reactions = useSyncExternalStore(subscribe, () => readQuickReactions(userId));
  const save = useCallback((next: readonly string[]) => saveQuickReactions(userId, next), [userId]);
  return [reactions, save] as const;
}

function removeSets(keep: (key: string) => boolean) {
  try {
    for (const item of Object.keys(localStorage)) {
      if (item.startsWith(root) && !keep(item)) localStorage.removeItem(item);
    }
  } catch {
    /* Storage may be disabled. Sign-in and sign-out must still complete. */
  }
  notify();
}

/** Explicit sign-out removes the account's set, like its drafts. */
export function clearAccountQuickReactions(userId: number) {
  removeSets((item) => item !== key(userId));
}

/** An expired session keeps the set. Another account signing in removes the other sets. */
export function keepOnlyAccountQuickReactions(userId: number) {
  removeSets((item) => item === key(userId));
}
