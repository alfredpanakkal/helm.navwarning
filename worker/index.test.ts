import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dispatchApiRequest, handleRequest, type WorkerEnv } from './index';
import { getRuntimeEnv } from '../server/runtimeEnv';

function createEnv() {
  const assetFetch = vi.fn(async (_request: Request) => new Response('asset'));
  return { env: { ASSETS: { fetch: assetFetch } } as WorkerEnv, assetFetch };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Cloudflare Worker static routing', () => {
  it('declares the required Wrangler Previews block for hosted branch deployments', () => {
    const config = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8')) as {
      previews?: Record<string, unknown>;
    };
    expect(config.previews).toEqual({});
  });

  it('redirects the legacy sources URL', async () => {
    const { env, assetFetch } = createEnv();
    const response = await handleRequest(new Request('https://navarea.example/sources'), env);
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe('https://navarea.example/?tab=sources');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(assetFetch).not.toHaveBeenCalled();
  });

  it('serves a prerendered warning detail page before considering the noindex shell', async () => {
    const { env, assetFetch } = createEnv();
    const response = await handleRequest(new Request('https://navarea.example/navarea/III/warning/123-26?from=map'), env);
    expect(response.status).toBe(200);
    expect(new URL(assetFetch.mock.calls[0][0].url).pathname).toBe('/navarea/III/warning/123-26');
    expect(assetFetch).toHaveBeenCalledTimes(1);
  });

  it('uses the noindex warning shell only when a static warning page is missing', async () => {
    const { env, assetFetch } = createEnv();
    assetFetch.mockResolvedValueOnce(new Response('not found', { status: 404 }));
    const response = await handleRequest(new Request('https://navarea.example/navarea/III/warning/123-26?from=map'), env);
    expect(response.status).toBe(200);
    expect(new URL(assetFetch.mock.calls[0][0].url).pathname).toBe('/navarea/III/warning/123-26');
    expect(new URL(assetFetch.mock.calls[1][0].url).pathname).toBe('/warning-shell');
    expect(new URL(assetFetch.mock.calls[1][0].url).search).toBe('?from=map');
    expect(assetFetch).toHaveBeenCalledTimes(2);
  });

  it('maps admin and console URLs to their built HTML entry points with noindex headers', async () => {
    const { env, assetFetch } = createEnv();
    const response = await handleRequest(new Request('https://navarea.example/console'), env);
    expect(new URL(assetFetch.mock.calls[0][0].url).pathname).toBe('/console.html');
    expect(response.headers.get('x-frame-options')).toBe('DENY');
    expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow, noarchive');
  });

  it('serves static assets with security headers', async () => {
    const { env } = createEnv();
    const response = await handleRequest(new Request('https://navarea.example/'), env);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  });
});

describe('Cloudflare Worker API runtime', () => {
  it('runs admin verification locally and rejects missing bearer tokens', async () => {
    const { env } = createEnv();
    const response = await dispatchApiRequest(new Request('https://navarea.example/api/admin/verify'), env);
    expect(response.status).toBe(401);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    await expect(response.json()).resolves.toMatchObject({ authenticated: false, code: 'UNAUTHORIZED' });
  });

  it('returns a local 404 for unknown API routes', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env } = createEnv();
    const response = await dispatchApiRequest(new Request('https://navarea.example/api/not-a-route'), env);
    expect(response.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rewrites tile paths to the local tile handler', async () => {
    const fetchMock = vi.fn(async (..._args: any[]) => new Response('tile', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env } = createEnv();
    const response = await dispatchApiRequest(new Request('https://navarea.example/api/tiles/osm/4/8/6'), env);
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('tile.openstreetmap.org/4/8/6.png');
  });

  it('fails closed when the CARTO secret is missing', async () => {
    const { env } = createEnv();
    const response = await dispatchApiRequest(new Request('https://navarea.example/api/tiles/carto/voyager/4/8/6'), env);
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ code: 'CARTO_KEY_MISSING' });
  });

  it('rejects malformed JSON before invoking a handler', async () => {
    const { env } = createEnv();
    const response = await dispatchApiRequest(new Request('https://navarea.example/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid',
    }), env);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ code: 'INVALID_JSON' });
  });

  it('isolates Worker bindings across concurrent API requests', async () => {
    const handler = async (_req: any, res: any) => {
      await Promise.resolve();
      res.status(200).json({ url: getRuntimeEnv('SUPABASE_URL') });
    };
    const firstEnv = { ...createEnv().env, SUPABASE_URL: 'https://first.supabase.co' };
    const secondEnv = { ...createEnv().env, SUPABASE_URL: 'https://second.supabase.co' };

    const [first, second] = await Promise.all([
      dispatchApiRequest(
        new Request('https://navarea.example/api/test'),
        firstEnv,
        { '/api/test': handler },
      ),
      dispatchApiRequest(
        new Request('https://navarea.example/api/test'),
        secondEnv,
        { '/api/test': handler },
      ),
    ]);

    await expect(first.json()).resolves.toEqual({ url: 'https://first.supabase.co' });
    await expect(second.json()).resolves.toEqual({ url: 'https://second.supabase.co' });
  });


  it('rejects streamed API request bodies larger than the configured limit before invoking the handler', async () => {
    const { env } = createEnv();
    const handler = vi.fn(async (_req: any, res: any) => res.status(200).json({ ok: true }));
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(2 * 1024 * 1024 + 1));
        controller.close();
      },
    });
    const request = new Request('https://navarea.example/api/test', {
      method: 'POST',
      body,
      duplex: 'half',
    } as RequestInit);

    const response = await dispatchApiRequest(request, env, { '/api/test': handler });

    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toMatchObject({ code: 'REQUEST_TOO_LARGE' });
    expect(handler).not.toHaveBeenCalled();
  });

  it('adapts JSON bodies, query parameters and handler responses', async () => {
    const { env } = createEnv();
    const handler = vi.fn(async (req: any, res: any) => {
      expect(req.body).toEqual({ hello: 'world' });
      expect(req.query.limit).toBe('12');
      res.status(201).json({ ok: true });
    });
    const response = await dispatchApiRequest(
      new Request('https://navarea.example/api/test?limit=12', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hello: 'world' }),
      }),
      env,
      { '/api/test': handler },
    );
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({ ok: true });
  });
});


describe('Cloudflare Worker admin rate limiting', () => {
  it('blocks excessive warning sync requests before reading the request body', async () => {
    const limiter = { limit: vi.fn(async () => ({ success: false })) };
    const env = { ...createEnv().env, ADMIN_SYNC_LIMITER: limiter } as WorkerEnv;
    const response = await dispatchApiRequest(new Request('https://navarea.example/api/supabase/sync', {
      method: 'POST',
      headers: { 'CF-Connecting-IP': '203.0.113.10', 'Content-Type': 'application/json' },
      body: JSON.stringify({ warnings: [] }),
    }), env);

    expect(limiter.limit).toHaveBeenCalledWith({ key: '203.0.113.10' });
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('60');
    await expect(response.json()).resolves.toMatchObject({ code: 'RATE_LIMITED' });
  });

  it('uses a separate limiter for Gemini diagnostics', async () => {
    const limiter = { limit: vi.fn(async () => ({ success: false })) };
    const env = { ...createEnv().env, ADMIN_GEMINI_LIMITER: limiter } as WorkerEnv;
    const response = await dispatchApiRequest(new Request('https://navarea.example/api/admin/test-gemini', {
      method: 'POST',
      headers: { 'CF-Connecting-IP': '203.0.113.11', 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'health check' }),
    }), env);

    expect(limiter.limit).toHaveBeenCalledWith({ key: '203.0.113.11' });
    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toMatchObject({ code: 'RATE_LIMITED' });
  });

  it('fails closed when a protected route has no rate-limit binding', async () => {
    const { env } = createEnv();
    const response = await dispatchApiRequest(new Request('https://navarea.example/api/supabase/sync', {
      method: 'POST',
      headers: { 'CF-Connecting-IP': '203.0.113.12' },
    }), env);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ code: 'RATE_LIMITER_UNAVAILABLE' });
  });

  it('does not consume a rate-limit token for CORS preflight requests', async () => {
    const limiter = { limit: vi.fn(async () => ({ success: false })) };
    const env = { ...createEnv().env, ADMIN_SYNC_LIMITER: limiter } as WorkerEnv;
    const response = await dispatchApiRequest(new Request('https://navarea.example/api/supabase/sync', {
      method: 'OPTIONS',
      headers: { 'CF-Connecting-IP': '203.0.113.13' },
    }), env);

    expect(response.status).toBe(200);
    expect(limiter.limit).not.toHaveBeenCalled();
  });

  it('declares distinct Worker rate-limit bindings for sync and Gemini diagnostics', () => {
    const config = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8')) as {
      ratelimits?: Array<{ name: string; namespace_id: string; simple: { limit: number; period: number } }>;
    };

    expect(config.ratelimits).toEqual([
      { name: 'ADMIN_SYNC_LIMITER', namespace_id: '9277001', simple: { limit: 5, period: 60 } },
      { name: 'ADMIN_GEMINI_LIMITER', namespace_id: '9277002', simple: { limit: 3, period: 60 } },
    ]);
  });

  it('preserves the admin authorization guard when the rate limit allows a request', async () => {
    const limiter = { limit: vi.fn(async () => ({ success: true })) };
    const env = { ...createEnv().env, ADMIN_SYNC_LIMITER: limiter } as WorkerEnv;
    const response = await dispatchApiRequest(new Request('https://navarea.example/api/supabase/sync', {
      method: 'POST',
      headers: { 'CF-Connecting-IP': '203.0.113.14', 'Content-Type': 'application/json' },
      body: JSON.stringify({ warnings: [] }),
    }), env);

    expect(limiter.limit).toHaveBeenCalledWith({ key: '203.0.113.14' });
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('fails closed when the rate-limit binding throws', async () => {
    const limiter = { limit: vi.fn(async () => { throw new Error('binding unavailable'); }) };
    const env = { ...createEnv().env, ADMIN_GEMINI_LIMITER: limiter } as WorkerEnv;
    const response = await dispatchApiRequest(new Request('https://navarea.example/api/admin/test-gemini', {
      method: 'POST',
      headers: { 'CF-Connecting-IP': '203.0.113.15' },
    }), env);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ code: 'RATE_LIMITER_UNAVAILABLE' });
  });

});
