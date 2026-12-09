const DEFAULT_API_ORIGIN = 'https://helmwarning.vercel.app';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

const HOP_BY_HOP_HEADERS = [
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'content-length',
];

export interface WorkerEnv {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
  API_ORIGIN?: string;
}

function rewriteTileUrl(url: URL): URL {
  const rewritten = new URL(url);
  const carto = rewritten.pathname.match(/^\/api\/tiles\/carto\/([^/]+)\/(\d+)\/(\d+)\/(\d+)$/);
  const osm = rewritten.pathname.match(/^\/api\/tiles\/osm\/(\d+)\/(\d+)\/(\d+)$/);
  const openSeaMap = rewritten.pathname.match(/^\/api\/tiles\/openseamap\/(\d+)\/(\d+)\/(\d+)$/);

  if (carto) {
    rewritten.pathname = '/api/tiles';
    rewritten.searchParams.set('provider', 'carto');
    rewritten.searchParams.set('style', carto[1]);
    rewritten.searchParams.set('z', carto[2]);
    rewritten.searchParams.set('x', carto[3]);
    rewritten.searchParams.set('y', carto[4]);
  } else if (osm || openSeaMap) {
    const match = osm || openSeaMap;
    rewritten.pathname = '/api/tiles';
    rewritten.searchParams.set('provider', osm ? 'osm' : 'openseamap');
    rewritten.searchParams.set('z', match![1]);
    rewritten.searchParams.set('x', match![2]);
    rewritten.searchParams.set('y', match![3]);
  }

  return rewritten;
}

function addHeaders(response: Response, values: Record<string, string>): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(values)) headers.set(name, value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function proxyApiRequest(request: Request, env: WorkerEnv): Promise<Response> {
  let apiOrigin: URL;
  try {
    apiOrigin = new URL(env.API_ORIGIN || DEFAULT_API_ORIGIN);
    if (apiOrigin.protocol !== 'https:' || apiOrigin.username || apiOrigin.password) {
      throw new Error('API_ORIGIN must be an HTTPS origin without credentials.');
    }
  } catch {
    return addHeaders(
      Response.json({ error: 'API origin is not configured correctly.' }, { status: 500 }),
      SECURITY_HEADERS,
    );
  }

  const incomingUrl = new URL(request.url);
  const targetUrl = rewriteTileUrl(incomingUrl);
  targetUrl.protocol = apiOrigin.protocol;
  targetUrl.host = apiOrigin.host;
  targetUrl.username = '';
  targetUrl.password = '';

  const headers = new Headers(request.headers);
  for (const name of HOP_BY_HOP_HEADERS) headers.delete(name);
  headers.set('x-forwarded-host', incomingUrl.host);
  headers.set('x-forwarded-proto', incomingUrl.protocol.replace(':', ''));

  const clientIp = request.headers.get('cf-connecting-ip');
  if (clientIp) headers.set('x-forwarded-for', clientIp);

  const init: RequestInit = {
    method: request.method,
    headers,
    redirect: 'manual',
  };
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = request.body;
  }

  try {
    const upstream = await fetch(targetUrl, init);
    const isTileRequest = incomingUrl.pathname.startsWith('/api/tiles');
    return addHeaders(upstream, {
      ...SECURITY_HEADERS,
      ...(isTileRequest ? {} : { 'Cache-Control': 'no-store' }),
    });
  } catch {
    return addHeaders(
      Response.json({ error: 'The application API is temporarily unavailable.' }, { status: 502 }),
      SECURITY_HEADERS,
    );
  }
}

export async function handleRequest(request: Request, env: WorkerEnv): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;

  if (pathname === '/sources' || pathname === '/sources/') {
    return addHeaders(Response.redirect(new URL('/?tab=sources', url), 301), SECURITY_HEADERS);
  }

  if (/^\/navarea\/[^/]+\/warning\/[^/]+\/?$/.test(pathname)) {
    const assetUrl = new URL('/warning-shell/', url);
    assetUrl.search = url.search;
    return env.ASSETS.fetch(new Request(assetUrl, request));
  }

  const isAdminShell = pathname === '/admin' || pathname === '/admin/';
  const isConsoleShell = pathname === '/console' || pathname === '/console/';
  if (isAdminShell || isConsoleShell) {
    const assetUrl = new URL(isAdminShell ? '/admin.html' : '/console.html', url);
    const response = await env.ASSETS.fetch(new Request(assetUrl, request));
    return addHeaders(response, {
      ...SECURITY_HEADERS,
      'X-Frame-Options': 'DENY',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
    });
  }

  if (pathname === '/api' || pathname.startsWith('/api/')) {
    return proxyApiRequest(request, env);
  }

  return env.ASSETS.fetch(request);
}

export default {
  fetch(request: Request, env: WorkerEnv): Promise<Response> {
    return handleRequest(request, env);
  },
};
