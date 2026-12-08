import { failure, ProxyError } from './source';

/** Fixed widths keep the number of billable unique transformations per source small. */
export const VARIANT_WIDTHS = new Set([80, 160, 320, 640, 1280]);
export type VariantFormat = 'avif' | 'webp';
export interface Variant {
  width: number;
  format: VariantFormat;
}

// Cloudflare Images encodes AVIF only up to 1200px per side.
const AVIF_MAX_SIDE = 1200;
// AVIF input is Enterprise-only; GIF/WebP may be animated and keep their frames as WebP.
const ANIMATED = new Set(['image/gif', 'image/webp']);

/** Pick the smallest format the browser declared; without one, the original is served. */
export function variantFormat(accept: string | null): VariantFormat | null {
  const types = (accept ?? '')
    .toLowerCase()
    .split(',')
    .map((part) => part.split(';')[0].trim());
  if (types.includes('image/avif')) return 'avif';
  if (types.includes('image/webp')) return 'webp';
  return null;
}

function bytesStream(bytes: Uint8Array) {
  return new Response(bytes).body!;
}

/**
 * Downscale a validated image. Any Images failure (quota, unsupported input) or a result
 * that is not smaller falls back to the validated original bytes, as before resizing.
 */
export async function resizeImage(original: Response, variant: Variant, images: ImagesBinding) {
  if (original.status !== 200) return original;
  const headers = new Headers(original.headers);
  const type = headers.get('Content-Type') ?? '';
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await original.arrayBuffer());
  } catch {
    // The source stream already enforced the size limit and logged the failure.
    return failure(new ProxyError(502, 'upstream_failed'));
  }
  const passthrough = () => new Response(bytes, { headers });
  if (type === 'image/avif') return passthrough();
  try {
    const info = await images.info(bytesStream(bytes));
    if (!('width' in info) || !info.width || !info.height) return passthrough();
    const scale = Math.min(1, variant.width / info.width);
    const longest = Math.round(Math.max(info.width, info.height) * scale);
    const format =
      variant.format === 'avif' && !ANIMATED.has(type) && longest <= AVIF_MAX_SIDE
        ? 'image/avif'
        : 'image/webp';
    const result = await images
      .input(bytesStream(bytes))
      .transform({ width: variant.width, fit: 'scale-down' })
      .output({ format });
    const resized = new Uint8Array(await result.response().arrayBuffer());
    const resizedType = result.contentType();
    if (resizedType !== format || !resized.byteLength || resized.byteLength >= bytes.byteLength)
      return passthrough();
    headers.set('Content-Type', resizedType);
    return new Response(resized, { headers });
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'image_resize_failed',
        code:
          error && typeof error === 'object' && 'code' in error && typeof error.code === 'number'
            ? error.code
            : undefined,
      }),
    );
    return passthrough();
  }
}
