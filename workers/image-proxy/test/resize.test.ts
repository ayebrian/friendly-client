import { env, exports as worker } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resizeImage, variantFormat } from '../src/resize';

const appOrigin = 'https://friendly.hausmer.com';
const source = 'https://images.example.com/photo.png';
const BROWSER_ACCEPT = 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8';

function crc32(bytes: Uint8Array) {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

/** A real, decodable RGB gradient PNG, so the local Images binding can resize it. */
async function gradientPng(width: number, height: number) {
  const raw = new Uint8Array((width * 3 + 1) * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      raw.set([(x * 7) % 256, (y * 5) % 256, (x + y) % 256], y * (width * 3 + 1) + 1 + x * 3);
  const deflated = new Uint8Array(
    await new Response(
      new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate')),
    ).arrayBuffer(),
  );
  const chunk = (type: string, data: Uint8Array) => {
    const body = new Uint8Array([...new TextEncoder().encode(type), ...data]);
    const out = new Uint8Array(12 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    out.set(body, 4);
    view.setUint32(8 + data.length, crc32(body));
    return out;
  };
  const header = new Uint8Array(13);
  new DataView(header.buffer).setUint32(0, width);
  new DataView(header.buffer).setUint32(4, height);
  header.set([8, 2, 0, 0, 0], 8);
  return new Uint8Array([
    ...[137, 80, 78, 71, 13, 10, 26, 10],
    ...chunk('IHDR', header),
    ...chunk('IDAT', deflated),
    ...chunk('IEND', new Uint8Array()),
  ]);
}

function upstream(image: Uint8Array, type = 'image/png') {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockClear()
    .mockImplementation(async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.hostname === 'cloudflare-dns.com')
        return Response.json({ Status: 0, Answer: [{ type: 1, data: '93.184.215.14' }] });
      return new Response(image, { headers: { 'Content-Type': type } });
    });
}

function request(query: Record<string, string | string[] | undefined>, accept = BROWSER_ACCEPT) {
  const endpoint = new URL('https://proxy.example.com/image');
  for (const [key, value] of Object.entries(query))
    for (const item of [value ?? []].flat()) endpoint.searchParams.append(key, item);
  return worker.default.fetch(endpoint, {
    headers: { Origin: appOrigin, Accept: accept, 'CF-Connecting-IP': '203.0.113.7' },
  });
}

async function dimensions(response: Response) {
  const info = await env.IMAGES.info(new Response(await response.arrayBuffer()).body!);
  return 'width' in info ? [info.width, info.height] : [];
}

beforeEach(() => vi.restoreAllMocks());
afterEach(() => vi.restoreAllMocks());

describe('resized variants', () => {
  it('serves an 80px AVIF avatar variant when the browser accepts AVIF', async () => {
    upstream(await gradientPng(400, 300));
    const response = await request({ url: source, w: '80' });
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/avif');
    expect(response.headers.get('Vary')).toBe('Origin, Accept');
    expect(response.headers.get('Cache-Control')).toBe('private, max-age=3600, must-revalidate');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(await dimensions(response)).toEqual([80, 60]);
  });

  it('falls back to WebP when AVIF is not accepted or the result exceeds the AVIF side limit', async () => {
    upstream(await gradientPng(400, 300));
    const webp = await request({ url: source, w: '320' }, 'image/webp,*/*');
    expect(webp.headers.get('Content-Type')).toBe('image/webp');
    expect(await dimensions(webp)).toEqual([320, 240]);

    vi.restoreAllMocks();
    upstream(await gradientPng(1600, 400));
    const wide = await request({ url: source, w: '1280' });
    expect(wide.headers.get('Content-Type')).toBe('image/webp');
    expect(await dimensions(wide)).toEqual([1280, 320]);
  });

  it('never upscales a smaller source', async () => {
    upstream(await gradientPng(300, 200));
    const response = await request({ url: source, w: '640' });
    expect(response.status).toBe(200);
    expect(await dimensions(response)).toEqual([300, 200]);
  });

  it('serves the original when the browser declares no modern format, or without w', async () => {
    const png = await gradientPng(200, 100);
    upstream(png);
    const legacy = await request({ url: source, w: '80' }, '*/*');
    expect(legacy.headers.get('Content-Type')).toBe('image/png');
    expect(new Uint8Array(await legacy.arrayBuffer())).toEqual(png);
    const original = await request({ url: source });
    expect(original.headers.get('Content-Type')).toBe('image/png');
    expect(new Uint8Array(await original.arrayBuffer())).toEqual(png);
  });

  it.each([
    { url: source, w: '81' },
    { url: source, w: '0' },
    { url: source, w: '-80' },
    { url: source, w: '8e1' },
    { url: source, w: '' },
    { url: source, w: ['80', '160'] },
    { url: source, w: '80', h: '80' },
    { url: source, f: 'avif' },
  ])('rejects invalid variant parameters %o before any network access', async (query) => {
    const calls = upstream(await gradientPng(10, 10));
    const response = await request(query);
    expect(response.status).toBe(400);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(calls).not.toHaveBeenCalled();
  });

  it('keeps the source checks for variants: SVG and private hosts stay blocked', async () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>');
    upstream(svg, 'image/svg+xml');
    expect((await request({ url: source, w: '80' })).status).toBe(415);
    const calls = upstream(svg);
    expect((await request({ url: 'https://127.0.0.1/x.png', w: '80' })).status).toBe(403);
    expect(calls).not.toHaveBeenCalled();
  });
});

describe('resizeImage fallbacks', () => {
  const original = (bytes: Uint8Array, type: string) =>
    new Response(bytes, {
      headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=60, must-revalidate' },
    });
  const fakeImages = (output: () => Promise<ImageTransformationResult>, width = 1000) => {
    const transform = vi.fn();
    const binding = {
      info: vi.fn(async () => ({ format: 'image/png', fileSize: 1, width, height: width })),
      input: vi.fn(() => {
        const handle = {
          transform: (options: ImageTransform) => (transform(options), handle),
          output: vi.fn(output),
        };
        return handle;
      }),
    };
    return { binding: binding as unknown as ImagesBinding, raw: binding, transform };
  };
  const result = (bytes: Uint8Array, type: string) =>
    ({
      contentType: () => type,
      response: () => new Response(bytes),
    }) as unknown as ImageTransformationResult;
  const bytes = new Uint8Array(1000).fill(7);

  it('serves the validated original when Images rejects the request (quota 9422)', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { binding } = fakeImages(() =>
      Promise.reject(Object.assign(new Error('limit'), { code: 9422 })),
    );
    const response = await resizeImage(
      original(bytes, 'image/jpeg'),
      { width: 80, format: 'avif' },
      binding,
    );
    expect(response.headers.get('Content-Type')).toBe('image/jpeg');
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=60, must-revalidate');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
    expect(log).toHaveBeenCalledWith(JSON.stringify({ event: 'image_resize_failed', code: 9422 }));
  });

  it('keeps the original when the variant is not smaller or has another type', async () => {
    for (const [out, type] of [
      [new Uint8Array(1000), 'image/avif'],
      [new Uint8Array(10), 'image/png'],
    ] as const) {
      const { binding } = fakeImages(async () => result(out, type));
      const response = await resizeImage(
        original(bytes, 'image/jpeg'),
        { width: 80, format: 'avif' },
        binding,
      );
      expect(response.headers.get('Content-Type')).toBe('image/jpeg');
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
    }
  });

  it('outputs WebP for GIF sources so animations keep their frames', async () => {
    const { binding, raw, transform } = fakeImages(async () =>
      result(new Uint8Array(10), 'image/webp'),
    );
    const response = await resizeImage(
      original(bytes, 'image/gif'),
      { width: 640, format: 'avif' },
      binding,
    );
    expect(response.headers.get('Content-Type')).toBe('image/webp');
    expect(transform).toHaveBeenCalledWith({ width: 640, fit: 'scale-down' });
    const handle = raw.input.mock.results[0].value as { output: ReturnType<typeof vi.fn> };
    expect(handle.output).toHaveBeenCalledWith({ format: 'image/webp' });
  });

  it('passes AVIF sources and error responses through without calling Images', async () => {
    const { binding, raw } = fakeImages(async () => result(new Uint8Array(1), 'image/avif'));
    const avif = await resizeImage(
      original(bytes, 'image/avif'),
      { width: 80, format: 'avif' },
      binding,
    );
    expect(new Uint8Array(await avif.arrayBuffer())).toEqual(bytes);
    const missing = Response.json({ error: 'upstream_failed' }, { status: 404 });
    expect(await resizeImage(missing, { width: 80, format: 'avif' }, binding)).toBe(missing);
    expect(raw.info).not.toHaveBeenCalled();
    expect(raw.input).not.toHaveBeenCalled();
  });
});

describe('variantFormat', () => {
  it.each([
    [BROWSER_ACCEPT, 'avif'],
    ['image/webp,*/*', 'webp'],
    ['IMAGE/WEBP;q=0.9', 'webp'],
    ['image/png,image/*;q=0.8,*/*;q=0.5', null],
    [null, null],
  ])('maps Accept %s to %s', (accept, format) => {
    expect(variantFormat(accept)).toBe(format);
  });
});
