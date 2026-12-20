import loginHandler from '../api/admin/login.js';
import geminiHandler from '../api/admin/test-gemini.js';
import verifyHandler from '../api/admin/verify.js';
import auditHandler from '../api/admin/warning-audit.js';
import editHandler from '../api/admin/warning-edit.js';
import pipelineRunsHandler from '../api/pipeline/runs.js';
import supabaseStatusHandler from '../api/supabase/status.js';
import supabaseSyncHandler from '../api/supabase/sync.js';
import tilesHandler from '../api/tiles/index.js';
import { runWithRuntimeEnvironment } from '../server/workerRuntimeEnv.js';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

export interface WorkerEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
  SUPABASE_URL?: string;
  SUPABASE_SECRET_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  GEMINI_API_KEY?: string;
  CARTO_API_KEY?: string;
  ADMIN_SYNC_LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> };
  ADMIN_GEMINI_LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

type ApiHandler = (request: any, response: any) => Promise<unknown> | unknown;

const API_HANDLERS: Record<string, ApiHandler> = {
  '/api/admin/login': loginHandler,
  '/api/admin/test-gemini': geminiHandler,
  '/api/admin/verify': verifyHandler,
  '/api/admin/warning-audit': auditHandler,
  '/api/admin/warning-edit': editHandler,
  '/api/pipeline/runs': pipelineRunsHandler,
  '/api/supabase/status': supabaseStatusHandler,
  '/api/supabase/sync': supabaseSyncHandler,
  '/api/tiles': tilesHandler,
};

function addHeaders(response: Response, values: Record<string, string>): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(values)) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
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

function queryRecord(url: URL): Record<string, string | string[]> {
  const query: Record<string, string | string[]> = {};
  for (const key of new Set(url.searchParams.keys())) {
    const values = url.searchParams.getAll(key);
    query[key] = values.length > 1 ? values : values[0] ?? '';
  }
  return query;
}

const ADMIN_RATE_LIMIT_ROUTES = {
  '/api/supabase/sync': 'ADMIN_SYNC_LIMITER',
  '/api/admin/test-gemini': 'ADMIN_GEMINI_LIMITER',
} as const;

async function enforceAdminRateLimit(
  route: string,
  request: Request,
  env: WorkerEnv,
): Promise<Response | null> {
  if (request.method !== 'POST' || !(route in ADMIN_RATE_LIMIT_ROUTES)) return null;

  const bindingName = ADMIN_RATE_LIMIT_ROUTES[route as keyof typeof ADMIN_RATE_LIMIT_ROUTES];
  const limiter = env[bindingName];
  if (!limiter) {
    return Response.json(
      { error: 'The administrative rate limiter is unavailable.', code: 'RATE_LIMITER_UNAVAILABLE' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    // Cloudflare supplies CF-Connecting-IP for requests reaching this Worker.
    // The fallback keeps local/test invocations fail-safe by sharing one bucket.
    const clientIp = request.headers.get('CF-Connecting-IP')?.trim() || 'unknown';
    const { success } = await limiter.limit({ key: clientIp });
    if (!success) {
      return Response.json(
        { error: 'Too many requests. Try again later.', code: 'RATE_LIMITED' },
        { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' } },
      );
    }
    return null;
  } catch (error) {
    console.error('[Worker API] Admin rate limiter failed:', error);
    return Response.json(
      { error: 'The administrative rate limiter is temporarily unavailable.', code: 'RATE_LIMITER_UNAVAILABLE' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}

const MAX_API_REQUEST_BYTES = 2 * 1024 * 1024;

class RequestBodyTooLargeError extends Error {
  constructor() {
    super('Request body exceeds the 2 MiB API limit.');
    this.name = 'RequestBodyTooLargeError';
  }
}

async function readLimitedRequestBody(request: Request): Promise<string> {
  const declaredLength = request.headers.get('content-length');
  if (declaredLength !== null) {
    const parsedLength = Number(declaredLength);
    if (Number.isFinite(parsedLength) && parsedLength > MAX_API_REQUEST_BYTES) {
      throw new RequestBodyTooLargeError();
    }
  }

  const reader = request.body?.getReader();
  if (!reader) return '';

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_API_REQUEST_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new RequestBodyTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

async function createApiRequest(request: Request, url: URL) {
  let body: unknown;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const raw = await readLimitedRequestBody(request);
    if (raw) {
      if ((request.headers.get('content-type') || '').includes('application/json')) {
        try { body = JSON.parse(raw); }
        catch { throw new SyntaxError('Request body must contain valid JSON.'); }
      } else {
        body = raw;
      }
    }
  }
  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => { headers[key.toLowerCase()] = value; });
  return { method: request.method, headers, body, query: queryRecord(url), url: url.pathname + url.search };
}

function createApiResponse() {
  let statusCode = 200;
  let body: BodyInit | null = null;
  let completed = false;
  const headers = new Headers();
  const toBody = (value: unknown): BodyInit | null => {
    if (value == null) return null;
    if (typeof value === 'string' || value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return value as BodyInit;
    return String(value);
  };
  const response = {
    setHeader(name: string, value: string | number | readonly string[]) {
      headers.set(name, Array.isArray(value) ? value.join(', ') : String(value));
      return response;
    },
    status(code: number) { statusCode = code; return response; },
    json(value: unknown) {
      headers.set('Content-Type', 'application/json; charset=utf-8');
      body = JSON.stringify(value);
      completed = true;
      return response;
    },
    send(value?: unknown) { body = toBody(value); completed = true; return response; },
    end(value?: unknown) { body = toBody(value); completed = true; return response; },
    toResponse() {
      if (!completed) { statusCode = 204; body = null; }
      if (statusCode === 204 || statusCode === 304) body = null;
      return new Response(body, { status: statusCode, headers });
    },
  };
  return response;
}

export async function dispatchApiRequest(
  request: Request,
  env: WorkerEnv,
  handlers: Record<string, ApiHandler> = API_HANDLERS,
): Promise<Response> {
  const routedUrl = rewriteTileUrl(new URL(request.url));
  const route = routedUrl.pathname.replace(/\/$/, '') || '/';
  const handler = handlers[route];
  if (!handler) {
    return addHeaders(Response.json({ error: 'API route not found.', code: 'NOT_FOUND' }, { status: 404 }), SECURITY_HEADERS);
  }

  try {
    const rateLimitResponse = await enforceAdminRateLimit(route, request, env);
    if (rateLimitResponse) return addHeaders(rateLimitResponse, SECURITY_HEADERS);

    const apiResponse = await runWithRuntimeEnvironment(
      env as unknown as Record<string, unknown>,
      async () => {
        const apiRequest = await createApiRequest(request, routedUrl);
        const response = createApiResponse();
        await handler(apiRequest, response);
        return response.toResponse();
      },
    );
    return addHeaders(apiResponse, {
      ...SECURITY_HEADERS,
      'Cache-Control': route === '/api/tiles'
        ? 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800'
        : 'no-store',
    });
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return addHeaders(Response.json({ error: error.message, code: 'REQUEST_TOO_LARGE' }, { status: 413 }), SECURITY_HEADERS);
    }
    if (error instanceof SyntaxError) {
      return addHeaders(Response.json({ error: error.message, code: 'INVALID_JSON' }, { status: 400 }), SECURITY_HEADERS);
    }
    console.error('[Worker API] Handler failed:', error);
    return addHeaders(Response.json({ error: 'The application API is temporarily unavailable.' }, { status: 500 }), SECURITY_HEADERS);
  }
}

export async function handleRequest(request: Request, env: WorkerEnv): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;

  if (pathname === '/sources' || pathname === '/sources/') {
    return addHeaders(Response.redirect(new URL('/?tab=sources', url), 301), SECURITY_HEADERS);
  }
  if (/^\/navarea\/[^/]+\/warning\/[^/]+\/?$/.test(pathname)) {
    // Prefer the prerendered warning page. Only use the noindex shell when
    // the requested warning was added after the last deployment (or is absent).
    const staticResponse = await env.ASSETS.fetch(request);
    if (staticResponse.status !== 404) {
      return addHeaders(staticResponse, SECURITY_HEADERS);
    }

    const shellUrl = new URL('/warning-shell', url);
    shellUrl.search = url.search;
    return addHeaders(await env.ASSETS.fetch(new Request(shellUrl, request)), SECURITY_HEADERS);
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
  if (pathname === '/api' || pathname.startsWith('/api/')) return dispatchApiRequest(request, env);
  return addHeaders(await env.ASSETS.fetch(request), SECURITY_HEADERS);
}

export default {
  fetch(request: Request, env: WorkerEnv): Promise<Response> { return handleRequest(request, env); },
};
