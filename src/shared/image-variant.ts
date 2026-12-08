/** Widths the image proxy resizes to; keep in sync with `VARIANT_WIDTHS` in workers/image-proxy. */
export type VariantWidth = 80 | 160 | 320 | 640 | 1280;

/** Avatars are 40px (64px on profiles); 2x covers high-density screens. */
export const AVATAR_WIDTH = { 40: 80, 64: 160 } as const satisfies Record<number, VariantWidth>;
/** Reply previews are 48px squares. */
export const THUMBNAIL_WIDTH: VariantWidth = 160;
/** The post column is at most 640px wide; smaller sources are never upscaled. */
export const FEED_IMAGE_WIDTH: VariantWidth = 1280;

/** The proxy URL for `source`: the original without `width`, otherwise a resized copy. */
export function proxyImageUrl(source: URL, proxyUrl: string, width?: VariantWidth) {
  const proxy = new URL(proxyUrl, window.location.href);
  proxy.searchParams.set('url', source.href);
  if (width) proxy.searchParams.set('w', String(width));
  return proxy;
}

/**
 * A resized copy of an image that is safe to load directly (a Friendly download).
 * Same-origin, blob and non-HTTPS sources stay as they are; so does everything without a proxy.
 */
export function resizedImageUrl(source: string, proxyUrl: string | undefined, width: VariantWidth) {
  if (!proxyUrl) return null;
  try {
    const url = new URL(source, window.location.href);
    if (url.protocol !== 'https:' || url.origin === window.location.origin) return null;
    return proxyImageUrl(url, proxyUrl, width);
  } catch {
    return null;
  }
}
