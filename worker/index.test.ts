import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleRequest, type WorkerEnv } from './index';

function createEnv(apiOrigin = 'https://helmwarning.vercel.app') {
  const assetFetch = vi.fn(async (_request: Request) => new Response('asset'));
  const env: WorkerEnv = {
    ASSETS: { fetch: assetFetch },
    API_ORIGIN: apiOrigin,
  };
  return { env, assetFetch };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Cloudflare Worker routing', () => {
  it('redirects the legacy sources URL to the public info tab', async () => {
    const { env, assetFetch } = createEnv();
    const response = await handleRequest(new Request('https://navarea.example/sources'), env);

    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe('https://navarea.example/?tab=sources');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(assetFetch).not.toHaveBeenCalled();
  });

  it('serves the warning shell for generated warning deep links', async () => {
    const { env, assetFetch } = createEnv();
    const request = new Request('https://navarea.example/navarea/III/warning/abc-123?from=map');
    await handleRequest(request, env);

    const rewritten = assetFetch.mock.calls[0][0];
    expect(new URL(rewritten.url).pathname).toBe('/warning-shell/');
    expect(new URL(rewritten.url).search).toBe('?from=map');
  });

  it('maps the admin and console URLs to their built HTML entry points', async () => {
    const { env, assetFetch } = createEnv();
    await handleRequest(new Request('https://navarea.example/console'), env);

    expect(new URL(assetFetch.mock.calls[0][0].url).pathname).toBe('/console.html');
  });

  it('proxies API requests and preserves the bearer token and security headers', async () => {
    const fetchMock = vi.fn(async () => new Response('ok', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env } = createEnv();
    const request = new Request('https://navarea.example/api/admin/verify', {
      headers: { Authorization: 'Bearer test-token' },
    });

    const response = await handleRequest(request, env);
    const [target, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];

    expect(target.toString()).toBe('https://helmwarning.vercel.app/api/admin/verify');
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer test-token');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it.each([
    ['/api/tiles/carto/voyager/4/8/6', 'carto', { style: 'voyager' }],
    ['/api/tiles/osm/4/8/6', 'osm', {}],
    ['/api/tiles/openseamap/4/8/6', 'openseamap', {}],
  ])('rewrites %s to the consolidated tile handler', async (path, provider, extra) => {
    const fetchMock = vi.fn(async () => new Response('tile', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { env } = createEnv();

    await handleRequest(new Request(`https://navarea.example${path}`), env);

    const [target] = fetchMock.mock.calls[0] as unknown as [URL];
    expect(target.pathname).toBe('/api/tiles');
    expect(target.searchParams.get('provider')).toBe(provider);
    expect(target.searchParams.get('z')).toBe('4');
    expect(target.searchParams.get('x')).toBe('8');
    expect(target.searchParams.get('y')).toBe('6');
    if ('style' in extra) expect(target.searchParams.get('style')).toBe(extra.style);
  });

  it('fails closed when the configured API origin is not HTTPS', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { env } = createEnv('http://untrusted.example');

    const response = await handleRequest(new Request('https://navarea.example/api/admin/verify'), env);

    expect(response.status).toBe(500);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps admin and console shells out of search results and frames', async () => {
    const { env } = createEnv();
    const response = await handleRequest(new Request('https://navarea.example/console'), env);

    expect(response.headers.get('x-frame-options')).toBe('DENY');
    expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow, noarchive');
  });
});
