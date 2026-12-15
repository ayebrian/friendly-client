import { Readable } from 'node:stream';
import type { IncomingMessage } from 'node:http';
import { describe, expect, it, vi } from 'vitest';
import { handleApiRequest } from '../bff/proxy.ts';
import { devRequest } from './bff-dev.ts';

function incoming(headers: Record<string, string>, encrypted: boolean) {
  return Object.assign(Readable.from(['{"email":"a@example.test"}']), {
    headers,
    method: 'POST',
    url: '/api/auth/email',
    socket: encrypted ? { encrypted: true } : {},
  }) as unknown as IncomingMessage;
}

describe('BFF dev middleware', () => {
  it.each([
    ['HTTP/1.1', { host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173' }, false],
    [
      'HTTPS over HTTP/2',
      {
        ':method': 'POST',
        ':scheme': 'https',
        ':authority': 'mc.example.ts.net:5192',
        ':path': '/api/auth/email',
        origin: 'https://mc.example.ts.net:5192',
      },
      true,
    ],
  ])('passes a same-origin sign-in over %s to Friendly', async (_, headers, encrypted) => {
    const request = devRequest(incoming(headers, encrypted));
    expect(new URL(request.url).origin).toBe(headers.origin);
    expect([...request.headers.keys()].some((name) => name.startsWith(':'))).toBe(false);
    const upstream = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
    const response = await handleApiRequest(request, {}, { fetch: upstream });
    expect(response.status).toBe(204);
    expect(upstream).toHaveBeenCalledOnce();
  });
});
