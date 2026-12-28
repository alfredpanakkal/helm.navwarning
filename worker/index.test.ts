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
    const response = await dispatchApiRequest(new Request('https://navarea.example/api/tiles/osm/4/8/6', {
      headers: { Referer: 'https://navarea.example/' },
    }), env);
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe('https://tile.openstreetmap.org/4/8/6.png');
    const init = fetchMock.mock.calls[0][1];
    expect(init.headers['User-Agent']).toContain('Helm.Warning/1.0');
    expect(init.headers['Referer']).toBe('https://navarea.example/');
    expect(response.headers.get('cache-control')).toBe('public, max-age=604800, s-maxage=604800');
  });

  it('rewrites OpenSeaMap tile paths and keeps their existing cache policy', async () => {
    const fetchMock = vi.fn(async (..._args: any[]) => new Response('tile', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env } = createEnv();
    const response = await dispatchApiRequest(new Request('https://navarea.example/api/tiles/openseamap/4/8/6'), env);
    expect(response.status).toBe(200);
    expect(String(fetchMock.mock.calls[0][0])).toBe('https://tiles.openseamap.org/seamark/4/8/6.png');
    expect(response.headers.get('cache-control')).toBe('public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800');
  });

  it('does not cache tile handler errors', async () => {
    const fetchMock = vi.fn(async (..._args: any[]) => new Response('upstream missing', { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env } = createEnv();
    const response = await dispatchApiRequest(new Request('https://navarea.example/api/tiles/osm/0/0/0'), env);
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('returns a local 404 for the retired CARTO tile path without upstream fetch', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env } = createEnv();
    const response = await dispatchApiRequest(new Request('https://navarea.example/api/tiles/carto/voyager/4/8/6'), env);
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ code: 'NOT_FOUND' });
    expect(fetchMock).not.toHaveBeenCalled();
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
