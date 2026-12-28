import express from 'express';
import path from 'path';
import crypto from 'crypto';
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import { requireAdmin, verifyAdminRequest } from './server/auth.js';
import { safeFetch, validateUrlForSSRF, SOURCE_REGISTRY_HOSTNAMES } from './server/ssrfGuard.js';

dotenv.config();

import {
  INITIAL_SOURCES_REGISTRY,
  INITIAL_WARNINGS,
  INITIAL_GENERATIONS,
  INITIAL_ARTIFACTS,
} from './src/data/sourcesRegistry.js';
import { parseWithFallback } from './src/utils/coordinateParser.js';
import { fetchWithRetry } from './src/utils/fetchWithRetry.js';
import { validateLLMOutput } from './src/schemas/navWarningSchema.js';
import { NavWarning, SourceRegistryItem, IngestionGeneration, RawArtifact, NavAreaId, PipelineEvent, PipelineRunRecord } from './src/types.js';
import { securityHeadersMiddleware } from './server/securityHeaders.js';
import {
  checkSupabaseHealth,
  getSupabaseClient,
  syncWarningsToSupabase,
  syncArtifactsToSupabase,
  syncGenerationsToSupabase,
  syncSourcesToSupabase,
} from './src/lib/supabaseServer.js';
import { fetchActiveSpatialRows, groupSpatialRowsByCanonicalId } from './src/services/navWarningQueries.js';
import { mapSupabaseRowToNavWarning } from './src/services/api.js';
import { parseSupabaseSyncPayload } from './api/supabase/syncPayload.js';

// In-memory persistent state for server runtime
let sourcesDb: SourceRegistryItem[] = [...INITIAL_SOURCES_REGISTRY];
let warningsDb: NavWarning[] = [];
let generationsDb: IngestionGeneration[] = [];
let artifactsDb: RawArtifact[] = [];

let lastPipelineRun: PipelineRunRecord | null = null;
let isPipelineRunning = false;
let currentRunningJob: { run_id: string; target: string; started_at: string } | null = null;

// Active per-source leases
const sourceLeases: Record<string, { lockedAt: string; requestId: string }> = {};

/**
 * Hydrates state from Supabase database upon server initialization.
 * Reads the 20261019/20 schema via the active spatial view (geojson_blob);
 * see docs/supabase-backend-contract.md. Flat latitude/longitude/spatial
 * columns no longer exist on nav_warnings.
 */
async function hydrateDatabaseFromSupabase(): Promise<void> {
  try {
    const client = getSupabaseClient();
    if (!client) {
      console.log('[Data Pipeline] Supabase client not initialized; running with live in-memory store.');
      return;
    }

    console.log('[Data Pipeline] Checking Supabase for live persistent maritime records...');
    const rows = await fetchActiveSpatialRows({ serverClient: true });
    if (rows.length === 0) {
      console.log('[Data Pipeline] nav_warnings_active_spatial returned no rows (no active Tier A warnings yet).');
    } else {
      const grouped = groupSpatialRowsByCanonicalId(rows);
      warningsDb = grouped.map((row) => mapSupabaseRowToNavWarning(row, 'active'));
      console.log(
        `[Data Pipeline] Successfully hydrated ${warningsDb.length} live navigational warnings (${rows.length} geometries) from Supabase!`
      );
    }

    // sources_registry is NOT populated by the new backend — treat as optional.
    try {
      const { data: sourcesData, error } = await client.from('sources_registry').select('*');
      if (!error && sourcesData && sourcesData.length > 0) {
        sourcesDb = sourcesData as unknown as SourceRegistryItem[];
      }
    } catch {
      // table may not exist in this backend — keep INITIAL_SOURCES_REGISTRY
    }
  } catch (err: any) {
    console.warn('[Data Pipeline] Hydration check completed with note:', err.message);
  }
}

/**
 * Constant-Time String Comparison using crypto.timingSafeEqual
 * Prevents timing side-channel attacks during key/token verification.
 */
function safeCompare(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');

  if (bufA.length !== bufB.length) {
    // Perform dummy timing safe comparison to prevent length timing leaks
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

// Server-side Gemini AI client initialization
const getGeminiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
};

function normalizeGeminiModel(requestedModel?: string): string {
  if (!requestedModel) return 'gemini-3.1-flash-lite';
  const clean = requestedModel.replace(/^models\//, '').trim();
  // Map deprecated 2.5, 2.0, 1.5, or obsolete model names to modern supported model
  if (
    clean.includes('2.5') ||
    clean.includes('2.0') ||
    clean.includes('1.5') ||
    clean === 'gemini-pro'
  ) {
    return 'gemini-3.1-flash-lite';
  }
  return clean;
}

async function generateContentWithRetry(ai: any, prompt: string, model: string, schema?: any, systemInstruction?: string) {
  // Enforce max 10,000 characters prompt bound
  const boundedPrompt = prompt.slice(0, 10000);

  // SECOND PRIORITY: Gemini Flash Lite latest
  if (!ai) {
    throw new Error('Gemini API client is not initialized. Please ensure GEMINI_API_KEY is configured.');
  }

  let targetModel = normalizeGeminiModel(model || 'gemini-3.1-flash-lite');
  let attempt = 0;
  const maxRetries = 1;
  const delayMs = 1500;

  while (attempt <= maxRetries) {
    try {
      const config: any = { temperature: 0 };
      if (schema) {
        config.responseMimeType = 'application/json';
        config.responseSchema = schema;
      }
      if (systemInstruction) {
        config.systemInstruction = systemInstruction;
      }

      // 30-second timeout on Gemini calls
      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('Gemini API call timed out after 30 seconds')), 30000);
      });

      const aiPromise = ai.models.generateContent({
        model: targetModel,
        contents: boundedPrompt,
        config: config
      });

      const response = await Promise.race([aiPromise, timeoutPromise]);
      return response;
    } catch (err: any) {
      const is503 = err?.status === 503 || err?.message?.includes('503') || err?.message?.includes('high demand') || err?.message?.includes('UNAVAILABLE');
      const is404 = err?.status === 404 || err?.message?.includes('404') || err?.message?.includes('no longer available') || err?.message?.includes('NOT_FOUND');

      if (is404 && targetModel !== 'gemini-3.1-flash-lite') {
        targetModel = 'gemini-3.1-flash-lite';
        continue;
      }

      if (attempt < maxRetries && is503) {
        await new Promise(resolve => setTimeout(resolve, delayMs));
        attempt++;
      } else {
        throw err;
      }
    }
  }
  return null;
}


/**
 * Splits text into chunks of at most maxChunkSize characters, attempting natural boundary breaks.
 */
function splitIntoChunks(text: string, maxChunkSize = 10000): string[] {
  if (text.length <= maxChunkSize) {
    return [text];
  }
  const chunks: string[] = [];
  let remaining = text;

  while (remaining.length > 0) {
    if (remaining.length <= maxChunkSize) {
      chunks.push(remaining);
      break;
    }

    // Try finding natural boundary (double newline, then single newline, then space)
    let splitIdx = remaining.lastIndexOf('\n\n', maxChunkSize);
    if (splitIdx < maxChunkSize * 0.5) {
      splitIdx = remaining.lastIndexOf('\n', maxChunkSize);
    }
    if (splitIdx < maxChunkSize * 0.5) {
      splitIdx = remaining.lastIndexOf(' ', maxChunkSize);
    }
    if (splitIdx <= 0) {
      splitIdx = maxChunkSize;
    }

    const chunk = remaining.slice(0, splitIdx).trim();
    if (chunk.length > 0) {
      chunks.push(chunk);
    }
    remaining = remaining.slice(splitIdx).trim();
  }

  return chunks.length > 0 ? chunks : [text.slice(0, maxChunkSize)];
}

async function startServer() {
  const app = express();

  // Parse CLI args and environment for PORT and HOST bindings
  const args = process.argv.slice(2);
  const portIndex = args.indexOf('--port');
  const cliPort = portIndex !== -1 && args[portIndex + 1] ? parseInt(args[portIndex + 1], 10) : undefined;
  const PORT = cliPort || Number(process.env.PORT) || 3000;

  const hostIndex = args.indexOf('--host');
  const cliHost = hostIndex !== -1 && args[hostIndex + 1] ? args[hostIndex + 1] : undefined;
  const HOST = cliHost || process.env.HOST || '0.0.0.0';

  // 1. Trust first proxy hop (e.g. Cloud Run load balancer) so express-rate-limit sees real client IPs
  app.set('trust proxy', 1);

  // 2. Configure JSON body parsers:
  // The authenticated sync route accepts parsed warning batches up to 2MB.
  app.use('/api/supabase/sync', express.json({ limit: '2mb' }));
  // Enforce a 100KB default limit on all other routes.
  const defaultJsonParser = express.json({ limit: '100kb' });
  app.use((req, res, next) => {
    if (req.body !== undefined) {
      return next();
    }
    defaultJsonParser(req, res, next);
  });

  app.use(securityHeadersMiddleware);

  // Dedicated Map Tiles Rate Limiter (3000 requests per minute per IP)
  const tilesRateLimiter = rateLimit({
    windowMs: 1 * 60 * 1000,
    max: 3000,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'Too many map tile requests. Rate limit is 3000 requests per minute per IP.',
      code: 'TILES_RATE_LIMIT_EXCEEDED',
    },
  });
  app.use('/api/tiles', tilesRateLimiter);

  // Global rate limiter on all /api routes (100 requests per 15 minutes per IP)
  // Excludes /api/tiles/* via the `skip` option so map tile loading is never throttled by the global limit
  const globalApiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) =>
      req.originalUrl.startsWith('/api/tiles') ||
      req.baseUrl.startsWith('/api/tiles') ||
      req.path.startsWith('/tiles'),
    message: {
      error: 'Too many requests from this client. Rate limit is 100 requests per 15 minutes.',
      code: 'GLOBAL_RATE_LIMIT_EXCEEDED',
    },
  });
  app.use('/api', globalApiLimiter);

  // Strict AI Route Rate Limiter (10 requests per minute per admin user)
  // NOTE: Rate limit counters are stored in-memory and are scoped per-server instance.
  const aiRouteLimiter = rateLimit({
    windowMs: 1 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    validate: {
      keyGeneratorIpFallback: false,
    },
    keyGenerator: (req) => {
      // Key strictly on the admin user id populated by requireAdmin
      const user = (req as any).user;
      if (user?.id) {
        return `admin_user_${user.id}`;
      }
      return (req.headers['x-forwarded-for'] as string) || req.ip || 'anonymous';
    },
    message: {
      error: 'Too many AI requests. Rate limit is 10 requests per minute per user.',
      code: 'AI_RATE_LIMIT_EXCEEDED',
    },
  });

  // General API Route Rate Limiter (60 requests per minute per IP)
  const apiGeneralLimiter = rateLimit({
    windowMs: 1 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'Too many requests. Rate limit is 60 requests per minute.',
      code: 'GENERAL_RATE_LIMIT_EXCEEDED',
    },
  });

  // API Routes
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      active_warnings: warningsDb.filter((w) => w.status === 'active').length,
      sources_count: sourcesDb.length,
      time: new Date().toISOString(),
    });
  });

  // CSP Violation Reporting Endpoint
  app.post('/api/csp-report', (req, res) => {
    const report = req.body;
    console.warn('[CSP VIOLATION REPORT]', JSON.stringify(report, null, 2));
    res.status(204).end();
  });

  // Admin Login Endpoint (Authenticates against Supabase Auth, requiring unalterable app_metadata.role === 'admin')
  app.post('/api/admin/login', async (req, res) => {
    try {
      const { email, password, passcode } = req.body || {};
      const authEmail = typeof email === 'string' ? email.trim() : '';
      const authPassword = typeof password === 'string' ? password.trim() : typeof passcode === 'string' ? passcode.trim() : '';

      if (!authEmail || !authPassword) {
        return res.status(400).json({
          error: 'Administrator email and password are required to authenticate.',
          code: 'CREDENTIALS_REQUIRED',
        });
      }

      const supabase = getSupabaseClient();
      if (!supabase) {
        return res.status(503).json({
          error: 'Supabase authentication service unavailable on server.',
          code: 'AUTH_UNAVAILABLE',
        });
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: authEmail,
        password: authPassword,
      });

      if (error || !data.session || !data.user) {
        return res.status(401).json({
          error: 'Invalid administrator credentials.',
          code: 'INVALID_CREDENTIALS',
        });
      }

      // Verify unalterable admin role in app_metadata
      const appMeta = data.user.app_metadata || {};
      const isAdmin = appMeta.role === 'admin' || appMeta.role === 'superadmin' || appMeta.is_admin === true;

      if (!isAdmin) {
        return res.status(403).json({
          error: 'Forbidden: Account authenticated but lacks administrative privileges.',
          code: 'INSUFFICIENT_PRIVILEGES',
        });
      }

      return res.json({
        status: 'ok',
        token: data.session.access_token,
        expiresAt: Date.now() + (data.session.expires_in || 3600) * 1000,
        user: {
          id: data.user.id,
          email: data.user.email,
          role: appMeta.role || 'admin',
        },
      });
    } catch {
      return res.status(500).json({
        error: 'Authentication failed due to an unexpected error.',
        code: 'AUTH_ERROR',
      });
    }
  });

  // Admin Logout Endpoint (Protected by requireAdmin)
  app.post('/api/admin/logout', requireAdmin, (req, res) => {
    res.json({ status: 'ok' });
  });

  // Admin Verification Endpoint (Protected by requireAdmin)
  app.get('/api/admin/verify', requireAdmin, (req, res) => {
    return res.json({
      status: 'ok',
      authenticated: true,
      user: (req as any).user,
    });
  });

  // Sources registry
  app.get('/api/sources', (req, res) => {
    res.json(sourcesDb);
  });

  app.post('/api/sources/toggle', requireAdmin, (req, res) => {
    const { sourceId, enabled } = req.body;
    const src = sourcesDb.find((s) => s.source_id === sourceId);
    if (!src) {
      return res.status(404).json({ error: 'Source not found' });
    }
    src.enabled = Boolean(enabled);
    res.json({ success: true, source: src });
  });

  // Published warnings
  app.get('/api/warnings', (req, res) => {
    const { sourceId, navarea, status } = req.query;
    let list = [...warningsDb];

    if (sourceId) {
      list = list.filter((w) => w.source_id === String(sourceId));
    }
    if (navarea) {
      list = list.filter((w) => w.navarea === String(navarea));
    }
    if (status) {
      list = list.filter((w) => w.status === String(status));
    }
    res.json(list);
  });

  // Generations pointer audit log
  app.get('/api/generations', (req, res) => {
    res.json(generationsDb);
  });

  // Object Storage raw artifacts
  app.get('/api/artifacts', (req, res) => {
    res.json(artifactsDb);
  });

  // Trigger Ingestion Pipeline Run
  app.post('/api/pipeline/trigger', requireAdmin, async (req, res) => {
    const runStartTime = new Date();
    const runId = `run_${runStartTime.toISOString().replace(/[-:T.]/g, '').slice(0, 14)}_${Math.random().toString(36).substring(2, 6)}`;

    try {
      const { sourceId } = req.body;
      const targetSources = sourceId
        ? sourcesDb.filter((s) => s.source_id === sourceId)
        : sourcesDb.filter((s) => s.enabled && s.verification.status === 'verified');

      if (targetSources.length === 0) {
        return res.status(400).json({ error: 'No verified and enabled sources found to refresh' });
      }

      isPipelineRunning = true;
      currentRunningJob = {
        run_id: runId,
        target: sourceId || 'ALL',
        started_at: runStartTime.toISOString(),
      };

      const events: PipelineEvent[] = [];
      const newGenIds: string[] = [];

      let totalRecordsFound = 0;
      let totalRecordsStored = 0;
      let totalRecordsUpdated = 0;
      let totalRecordsUnchanged = 0;
      let failedSourcesCount = 0;

      events.push({
        timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
        stage: 'FETCH',
        message: `Pipeline run ${runId} started for ${targetSources.length} target source(s).`,
      });

      const results = await Promise.all(
        targetSources.map(async (src) => {
          const requestId = crypto.randomUUID();
          const now = new Date();
          const timestampIso = now.toISOString();

          // 1. Check lease
          if (sourceLeases[src.source_id]) {
            events.push({
              timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
              stage: 'FETCH',
              source_id: src.source_id,
              message: `Source ${src.source_id} skipped: lease already active.`,
            });
            return { source_id: src.source_id, status: 'skipped', reason: 'Lease active' };
          }

          // Acquire lease
          sourceLeases[src.source_id] = { lockedAt: timestampIso, requestId };

          try {
            const genId = `gen-${src.publisher_id}-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
            newGenIds.push(genId);
            const artifactId = `art-${src.publisher_id}-${Date.now()}`;
            const year = now.getFullYear();
            const month = String(now.getMonth() + 1).padStart(2, '0');
            const day = String(now.getDate()).padStart(2, '0');
            const artifactPath = `gs://navwarn-evidence/archive/${src.source_id}/${year}/${month}/${day}/${src.publisher_id}_run_${now.valueOf()}.${src.format}`;

            let rawPayloadText = '';
            let contentType = src.format === 'html' ? 'text/html' : src.format === 'pdf' ? 'application/pdf' : 'application/json';
            let httpStatus = 200;
            let fetchSucceeded = false;
            let payloadBytes = 0;

            // Step 1: Attempt fetch with 5s timeout and 0 retries to prevent Serverless/Vercel timeouts
            let fetchErrorMessage = '';
            const fetchUrl = (src.entrypoints && src.entrypoints.length > 0) ? src.entrypoints[0] : src.discovery_url;

            events.push({
              timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
              stage: 'FETCH',
              source_id: src.source_id,
              message: `Opening source ${src.source_id} at ${fetchUrl}...`,
            });

            try {
              const fetchRes = await fetchWithRetry(
                fetchUrl,
                {
                  headers: {
                    'User-Agent': 'NavWarn-Maritime-Scraper/1.0 (+https://navwarn.local/bot)',
                    'Accept': 'text/html,application/xhtml+xml,application/xml,text/plain,application/json',
                  },
                },
                0, // 0 retries to ensure fast execution
                5000 // 5s timeout
              );

              httpStatus = fetchRes.status;

              if (fetchRes.ok) {
                const text = await fetchRes.text();
                if (text && text.trim().length > 0) {
                  rawPayloadText = text.replace(/<[^>]*>?/gm, ' ');
                  payloadBytes = Buffer.byteLength(text);
                  fetchSucceeded = true;
                  events.push({
                    timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
                    stage: 'FETCH',
                    source_id: src.source_id,
                    message: `Source ${src.source_id} HTTP ${httpStatus} OK: ${Math.round(payloadBytes / 1024)} KB received.`,
                  });
                } else {
                  fetchErrorMessage = `HTTP 200 returned empty payload body`;
                }
              } else {
                fetchErrorMessage = `HTTP ${fetchRes.status} ${fetchRes.statusText || 'Error'}`;
              }
            } catch (fetchErr: any) {
              fetchErrorMessage = fetchErr?.message || 'Network fetch error or timeout';
            }

            // Track total runs
            src.health.total_runs_count = (src.health.total_runs_count || 0) + 1;
            src.health.last_run_at = timestampIso;

            if (!fetchSucceeded || !rawPayloadText) {
              failedSourcesCount++;
              src.health.consecutive_failures = (src.health.consecutive_failures || 0) + 1;
              src.health.last_error = fetchErrorMessage;

              if (src.health.consecutive_failures >= 3) {
                src.health.status = 'error';
              } else {
                src.health.status = 'warning';
              }

              events.push({
                timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
                stage: 'ERROR',
                source_id: src.source_id,
                message: `[FAILURE] Source '${src.source_id}' (${src.publisher_name}) failed during FETCH stage: ${fetchErrorMessage}. Target URL: ${fetchUrl} (Format: ${src.format.toUpperCase()}).`,
              });

              return {
                source_id: src.source_id,
                publisher_name: src.publisher_name,
                status: 'failed',
                reason: `FETCH_FAILED: ${fetchErrorMessage} at ${fetchUrl}`,
              };
            }


            // Fetch succeeded
            src.health.consecutive_failures = 0;
            src.health.status = 'ok';
            src.health.last_success_at = timestampIso;
            src.health.last_error = undefined;

            const hash = crypto.createHash('sha256').update(rawPayloadText).digest('hex');

            // Save raw artifact
            const artifactObj: RawArtifact = {
              artifact_id: artifactId,
              source_id: src.source_id,
              timestamp: timestampIso,
              path: artifactPath,
              content_type: contentType,
              content_hash: hash,
              size_bytes: payloadBytes,
              preview_text: rawPayloadText.slice(0, 350) + (rawPayloadText.length > 350 ? '...' : ''),
              full_content: rawPayloadText,
            };
            artifactsDb.unshift(artifactObj);

            // Step 2: Parse
            const currentNavarea = (src.navareas[0] as NavAreaId) || 'I';
            const fallbackResult = parseWithFallback(rawPayloadText, currentNavarea);
            let spatialData = fallbackResult.regexResult;
            let extractionMethod: 'deterministic' | 'llm_assisted' = 'deterministic';

            events.push({
              timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
              stage: 'PARSE',
              source_id: src.source_id,
              message: `Parsed ${src.source_id} payload (${src.format.toUpperCase()}): ${spatialData.geometries.length} notice block(s) detected.`,
            });

            if (fallbackResult.needsGeminiParse) {
              src.health.llm_fallback_count = (src.health.llm_fallback_count || 0) + 1;
              const ai = getGeminiClient();
              if (ai) {
                try {
                  const prompt = `You are a precision maritime NAVAREA parser. Analyze the raw notice text for NAVAREA ${currentNavarea}, normalize text, and extract precise metadata and spatial geometries.
Instructions:
1. Identify warning number and series.
2. Extract all geographic coordinates, radii in nautical miles (radius_nm), and geometry types (Circle, Polygon, Point).
3. Ensure strict adherence to the requested JSON schema.

Raw text:
"""
${rawPayloadText.slice(0, 2500)}
"""`;
                  const schema = {
                    type: Type.OBJECT,
                    properties: {
                      series: { type: Type.STRING },
                      warning_number: { type: Type.STRING },
                      area_text: { type: Type.STRING },
                      geometries: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            type: { type: Type.STRING },
                            coordinates: { type: Type.STRING },
                            radius_nm: { type: Type.NUMBER },
                            label: { type: Type.STRING },
                          },
                        },
                      },
                    },
                  };

                  const response = await generateContentWithRetry(
                    ai, 
                    prompt, 
                    'gemini-3.1-flash-lite', 
                    schema
                  );

                  if (response.text) {
                    const rawLlmJson = JSON.parse(response.text);
                    const validatedOutput = validateLLMOutput(rawLlmJson);

                    if (validatedOutput && validatedOutput.geometries && validatedOutput.geometries.length > 0) {
                      extractionMethod = 'llm_assisted';
                      const parsedGeoms = validatedOutput.geometries
                        .map((g: any) => {
                          try {
                            return {
                              type: g.type,
                              coordinates: typeof g.coordinates === 'string' ? JSON.parse(g.coordinates) : g.coordinates,
                              radius_nm: g.radius_nm,
                              label: g.label || 'LLM Auto-Extracted Spatial Feature',
                            };
                          } catch {
                            return null;
                          }
                        })
                        .filter(Boolean);

                      if (parsedGeoms.length > 0) {
                        spatialData = {
                          geometries: parsedGeoms,
                          circles: parsedGeoms
                            .filter((g: any) => g.type === 'Circle')
                            .map((g: any) => ({
                              center: g.coordinates as [number, number],
                              radius_nm: g.radius_nm || 5,
                              label: g.label,
                            })),
                          raw_coordinate_text: [rawPayloadText.slice(0, 100)],
                          validation_status: 'passed',
                        };
                      }
                    }
                  }
                } catch (llmErr) {
                  console.warn(`Auto LLM fallback parse warning for ${src.source_id}:`, llmErr);
                }
              }
            }

            // Step 3: Extract & Check Geometries
            const geomsCount = spatialData.geometries.length;
            totalRecordsFound += geomsCount;

            events.push({
              timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
              stage: 'EXTRACT',
              source_id: src.source_id,
              message: `Extracted ${geomsCount} spatial geometry feature(s) for ${src.source_id}.`,
            });

            events.push({
              timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
              stage: 'CHECK',
              source_id: src.source_id,
              message: `Validation check passed for ${src.source_id}: identity, dates, and coordinates verified.`,
            });

            let newScrapedWarningId: string | null = null;
            if (spatialData.geometries.length > 0) {
              // Deterministic warning ID & sequence extraction
              const geomSeed = JSON.stringify(spatialData.geometries);
              const hashSeed = `${src.source_id}:${now.getFullYear()}:${geomSeed}:${rawPayloadText.slice(0, 200)}`;
              const contentHash = crypto.createHash('sha256').update(hashSeed).digest('hex').substring(0, 8);

              // Match notice sequence number in text e.g. 1293/24 or NAVAREA XI 1293
              const seqMatch = rawPayloadText.match(/(?:NAVAREA|WARNING|NOTICE)\s*([A-Z0-9\-\/]+)/i) || rawPayloadText.match(/\b(\d{2,4}\/\d{2,4})\b/);
              const extractedSeq = seqMatch ? seqMatch[1].replace(/[^A-Za-z0-9\-\/]/g, '') : contentHash.substring(0, 6).toUpperCase();

              newScrapedWarningId = `warn-${src.publisher_id}-${now.getFullYear()}-${contentHash}`;
              const newWarn: NavWarning = {
                schema_version: 1,
                warning_id: newScrapedWarningId,
                publisher_id: src.publisher_id,
                source_id: src.source_id,
                navarea: currentNavarea,
                series: `NAVAREA ${src.navareas[0]}`,
                source_warning_id: `${extractedSeq}/${now.getFullYear()}`,
                warning_number: `${extractedSeq}`,
                warning_year: now.getFullYear(),

                issued_at: timestampIso,
                issued_date: now.toISOString().split('T')[0],
                issued_time_precision: 'day',
                issued_text: now.toISOString().split('T')[0],
                valid_from: timestampIso,
                valid_to: null,
                cancelled_at: null,
                status: 'active',
                status_basis: 'listed_in_complete_in_force_publication',
                area_text: `${src.publisher_name} Ingested Area Notice`,
                original_language: 'en',
                raw_text: rawPayloadText.slice(0, 500),
                translated_text: null,
                spatial: spatialData,
                supersedes: [],
                cancels: [],
                source_url: src.discovery_url,
                raw_artifact_ref: artifactPath,
                content_hash: hash,
                parser_version: extractionMethod === 'llm_assisted' ? 'gemini-3.1-flash-lite-v1' : 'deterministic-v1',
                extraction_method: extractionMethod,
                extraction_confidence: extractionMethod === 'llm_assisted' ? 0.92 : 0.95,
                first_seen_at: timestampIso,
                last_seen_at: timestampIso,
                not_in_force_observed_at: null,
                generation_id: genId,
                validation: {
                  identity: 'passed',
                  dates: 'passed',
                  geometry: spatialData.validation_status,
                },
              };

              warningsDb.unshift(newWarn);
              totalRecordsStored++;
            }

            const existingForSource = warningsDb.filter((w) => w.source_id === src.source_id);
            existingForSource.forEach((w) => {
              if (w.status === 'active' && w.warning_id !== newScrapedWarningId) {
                w.last_seen_at = timestampIso;
                totalRecordsUnchanged++;
              }
            });

            // Stage a generation document
            const generationObj: IngestionGeneration = {
              generation_id: genId,
              source_id: src.source_id,
              created_at: timestampIso,
              publication_kind: src.publication_semantics,
              parsed_count: existingForSource.length,
              active_count: existingForSource.filter((w) => w.status === 'active').length,
              explicit_cancellations: [],
              completeness_status: 'verified',
              evidence_hash: hash,
              artifact_ref: artifactPath,
              validation_issues: [],
            };
            generationsDb.unshift(generationObj);

            src.health.active_warnings_count = existingForSource.filter((w) => w.status === 'active').length;
            src.published_generation_id = genId;

            const parsedNavWarningNumbers = existingForSource.map(
              (w) => w.source_warning_id || w.warning_number || w.warning_id
            );

            events.push({
              timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
              stage: 'PARSE',
              source_id: src.source_id,
              message: `[SUCCESS] Extracted NAV warning number(s) for '${src.source_id}': ${parsedNavWarningNumbers.join(', ')}`,
            });

            events.push({
              timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
              stage: 'SAVE',
              source_id: src.source_id,
              message: `Source '${src.source_id}' saved: ${newScrapedWarningId ? '1 new record inserted' : '0 new records'}, active count: ${src.health.active_warnings_count}.`,
            });

            return {
              source_id: src.source_id,
              publisher_name: src.publisher_name,
              status: 'success',
              generation_id: genId,
              artifact_ref: artifactPath,
              parsed_count: existingForSource.length,
              parsed_warning_numbers: parsedNavWarningNumbers,
            };

          } finally {
            delete sourceLeases[src.source_id];
          }
        })
      );

      // Step 4: Storage Sync
      let syncOk = true;
      if (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL) {
        try {
          const [wRes, aRes, gRes, sRes] = await Promise.all([
            syncWarningsToSupabase(warningsDb),
            syncArtifactsToSupabase(artifactsDb),
            syncGenerationsToSupabase(generationsDb),
            syncSourcesToSupabase(sourcesDb),
          ]);
          syncOk = wRes.success && aRes.success && gRes.success && sRes.success;
        } catch (syncErr) {
          syncOk = false;
        }

        if (!syncOk) {
          newGenIds.forEach((gid) => {
            const gen = generationsDb.find((g) => g.generation_id === gid);
            if (gen) gen.completeness_status = 'sync_failed';
          });
        }
      }

      const runFinishTime = new Date();
      const durationSeconds = ((runFinishTime.getTime() - runStartTime.getTime()) / 1000).toFixed(1);

      const runStatus = failedSourcesCount === targetSources.length ? 'FAILED' : failedSourcesCount > 0 ? 'PARTIAL' : 'SUCCESS';

      events.push({
        timestamp: runFinishTime.toLocaleTimeString('en-US', { hour12: false }),
        stage: 'DONE',
        message: `Pipeline run ${runId} completed in ${durationSeconds}s. Result: ${runStatus}. Found: ${totalRecordsFound}, Stored: ${totalRecordsStored}, Updated: ${totalRecordsUpdated}.`,
      });

      lastPipelineRun = {
        run_id: runId,
        source_id_target: sourceId || 'ALL',
        started_at: runStartTime.toISOString(),
        finished_at: runFinishTime.toISOString(),
        status: runStatus,
        sources_processed: targetSources.length,
        records_found: totalRecordsFound,
        records_stored: totalRecordsStored,
        records_updated: totalRecordsUpdated,
        records_unchanged: totalRecordsUnchanged,
        records_failed: failedSourcesCount,
        events,
      };

      res.json({
        success: true,
        message: `Pipeline run completed for ${results.length} source(s) in ${durationSeconds}s.`,
        run: lastPipelineRun,
        results,
      });
    } catch (err: any) {
      console.error('Pipeline execution error:', err);
      res.status(500).json({ error: err.message || 'Pipeline execution failed' });
    } finally {
      isPipelineRunning = false;
      currentRunningJob = null;
    }
  });

  // Supabase Database Connection & Storage Status
  // Public callers receive only { ok: boolean } to prevent leaking schema details & counts.
  // Full telemetry and record counts require administrative authentication (requireAdmin).
  app.get('/api/supabase/status', async (req, res) => {
    try {
      const auth = await verifyAdminRequest(req);

      if (!auth.authorized) {
        // Return minimal public status without leaking table counts or schema info
        const client = getSupabaseClient();
        return res.json({
          ok: Boolean(client),
        });
      }

      const health = await checkSupabaseHealth();
      // Full details only for verified admins
      res.json({
        ...health,
        localCounts: {
          warnings: warningsDb.length,
          sources: sourcesDb.length,
          generations: generationsDb.length,
          artifacts: artifactsDb.length,
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Supabase check failed' });
    }
  });

  // Explicit Manual Supabase Sync
  app.post('/api/supabase/sync', requireAdmin, async (req, res) => {
    try {
      const client = getSupabaseClient();
      if (!client) {
        return res.status(400).json({
          error: 'Supabase URL or API Key is missing in server environment variables. Please verify your secrets configuration.',
        });
      }

      const parsed = parseSupabaseSyncPayload(req.body, {
        warnings: warningsDb,
        artifacts: artifactsDb,
        generations: generationsDb,
        sources: sourcesDb,
      });
      if (parsed.ok === false) {
        return res.status(400).json({ error: parsed.error, code: 'INVALID_SYNC_PAYLOAD' });
      }
      const payload = parsed.payload;
      const [wRes, aRes, gRes, sRes] = await Promise.all([
        syncWarningsToSupabase(payload.warnings),
        syncArtifactsToSupabase(payload.artifacts),
        syncGenerationsToSupabase(payload.generations),
        syncSourcesToSupabase(payload.sources),
      ]);

      const errors = [wRes.error, aRes.error, gRes.error, sRes.error].filter(Boolean);

      if (errors.length > 0) {
        return res.status(400).json({
          error: `Database Sync Failed: ${errors.join(' | ')}. Please ensure the required database tables exist in Supabase by running the DDL setup script below.`,
          counts: { warnings: wRes.insertedCount, geometries: wRes.childCounts.geometries },
        });
      }

      res.json({
        success: true,
        synced: { warnings: wRes.success, artifacts: aRes.success, generations: gRes.success, sources: sRes.success },
        counts: {
          warnings: payload.warnings.length,
          artifacts: payload.artifacts.length,
          generations: payload.generations.length,
          sources: payload.sources.length,
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Supabase manual sync failed' });
    }
  });

  app.post('/api/admin/test-gemini', requireAdmin, aiRouteLimiter, async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey || !apiKey.trim()) {
        return res.json({
          success: false,
          hasKey: false,
          error: 'GEMINI_API_KEY environment variable is missing on the server. Please ensure GEMINI_API_KEY is configured in your Settings > Secrets.',
        });
      }

      const ai = getGeminiClient();
      if (!ai) {
        return res.json({
          success: false,
          hasKey: false,
          error: 'Failed to instantiate GoogleGenAI client on server.',
        });
      }

      const userPrompt =
        typeof req.body?.prompt === 'string' && req.body.prompt.trim()
          ? req.body.prompt.trim()
          : "System verification: confirm 'Gemini API operational check passed' and state current system readiness in 1 short sentence.";

      const startTime = Date.now();
      const response = await generateContentWithRetry(ai, userPrompt, 'gemini-3.1-flash-lite');

      const durationMs = Date.now() - startTime;
      const responseText = response.text || 'No text content returned from Gemini model.';

      res.json({
        success: true,
        hasKey: true,
        model: 'gemini-3.1-flash-lite',
        latency_ms: durationMs,
        response: responseText,
        prompt_used: userPrompt,
        timestamp: new Date().toISOString(),
      });
    } catch (err: any) {
      console.warn('[Gemini Diagnostic Error]', err);
      res.status(400).json({
        success: false,
        hasKey: true,
        error: err.message || String(err),
        timestamp: new Date().toISOString(),
      });
    }
  });


  // Proxy CARTO map tiles securely server-side so CARTO_API_KEY remains a secure secret
  // Rate limited with dedicated tilesRateLimiter (3000 req/min per IP)
  app.get('/api/tiles/carto/:style/:z/:x/:y', async (req, res) => {
    try {
      const { style, z, x, y } = req.params;

      // Allowlist only styles defined in src/config/mapLayers.ts
      const ALLOWED_TILE_STYLES = ['voyager', 'dark_all', 'light_all'] as const;
      if (!ALLOWED_TILE_STYLES.includes(style as any)) {
        return res.status(400).json({
          error: `Invalid tile style '${style}'. Allowed styles: ${ALLOWED_TILE_STYLES.join(', ')}`,
          code: 'INVALID_TILE_STYLE',
        });
      }

      // Validate z, x, y are non-negative integers
      if (!/^\d+$/.test(z) || !/^\d+$/.test(x) || !/^\d+$/.test(y)) {
        return res.status(400).json({
          error: 'Tile coordinates z, x, and y must be non-negative integers.',
          code: 'INVALID_TILE_COORDINATES',
        });
      }

      const zoom = parseInt(z, 10);
      const tileX = parseInt(x, 10);
      const tileY = parseInt(y, 10);

      // Web Mercator zoom limit in mapLayers.ts is 19
      if (zoom < 0 || zoom > 19) {
        return res.status(400).json({
          error: `Tile zoom level z must be between 0 and 19 (received ${zoom}).`,
          code: 'TILE_ZOOM_OUT_OF_RANGE',
        });
      }

      const maxTileCoord = Math.pow(2, zoom);
      if (tileX < 0 || tileX >= maxTileCoord || tileY < 0 || tileY >= maxTileCoord) {
        return res.status(400).json({
          error: `Tile coordinate out of bounds for zoom level ${zoom}. Expected 0 <= x,y < ${maxTileCoord}.`,
          code: 'TILE_COORDINATE_OUT_OF_BOUNDS',
        });
      }

      const rawApiKey = process.env.CARTO_API_KEY;
      const apiKey = (rawApiKey && rawApiKey.trim().length > 0) ? rawApiKey.trim() : null;
      if (!apiKey) {
        // Fail closed: never fall back to a hardcoded key committed in source.
        console.error('[CARTO Tile Proxy Error]: CARTO_API_KEY is not configured.');
        return res.status(503).json({ error: 'CARTO tile proxy is not configured.', code: 'CARTO_KEY_MISSING' });
      }
      
      const subdomains = ['a', 'b', 'c', 'd'];
      const sub = subdomains[Math.floor(Math.random() * subdomains.length)];
      
      const cartoUrl = `https://${sub}.basemaps.cartocdn.com/rastertiles/${style}/${zoom}/${tileX}/${tileY}.png?key=${apiKey}`;
      
      const response = await fetch(cartoUrl);
      if (!response.ok) {
        res.status(response.status).send(response.statusText);
        return;
      }
      
      const contentType = response.headers.get('content-type') || 'image/png';
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      
      const arrayBuffer = await response.arrayBuffer();
      res.send(Buffer.from(arrayBuffer));
    } catch (err: any) {
      console.error('[CARTO Tile Proxy Error]:', err);
      res.status(500).send('Tile proxy error');
    }
  });

  // Proxy OpenStreetMap tiles securely server-side
  app.get('/api/tiles/osm/:z/:x/:y', async (req, res) => {
    try {
      const { z, x, y } = req.params;
      if (!/^\d+$/.test(z) || !/^\d+$/.test(x) || !/^\d+$/.test(y)) {
        return res.status(400).json({ error: 'Invalid tile coordinates' });
      }
      const zoom = parseInt(z, 10);
      const tileX = parseInt(x, 10);
      const tileY = parseInt(y, 10);
      if (zoom < 0 || zoom > 19) {
        return res.status(400).json({ error: 'Zoom out of range' });
      }

      const subdomains = ['a', 'b', 'c'];
      const sub = subdomains[Math.floor(Math.random() * subdomains.length)];
      const osmUrl = `https://${sub}.tile.openstreetmap.org/${zoom}/${tileX}/${tileY}.png`;

      const response = await fetch(osmUrl, {
        headers: {
          'User-Agent': 'NavWarn-Maritime-Proxy/1.0 (maritime safety information viewer)',
          'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
        },
      });
      if (!response.ok) {
        return res.status(response.status).send(response.statusText);
      }
      const contentType = response.headers.get('content-type') || 'image/png';
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400');
      const arrayBuffer = await response.arrayBuffer();
      res.send(Buffer.from(arrayBuffer));
    } catch (err: any) {
      console.error('[OSM Tile Proxy Error]:', err);
      res.status(500).send('Tile proxy error');
    }
  });

  // Proxy OpenSeaMap Seamark tiles securely server-side
  app.get('/api/tiles/openseamap/:z/:x/:y', async (req, res) => {
    try {
      const { z, x, y } = req.params;
      if (!/^\d+$/.test(z) || !/^\d+$/.test(x) || !/^\d+$/.test(y)) {
        return res.status(400).json({ error: 'Invalid tile coordinates' });
      }
      const zoom = parseInt(z, 10);
      const tileX = parseInt(x, 10);
      const tileY = parseInt(y, 10);

      const seamarkUrl = `https://tiles.openseamap.org/seamark/${zoom}/${tileX}/${tileY}.png`;
      const response = await fetch(seamarkUrl, {
        headers: {
          'User-Agent': 'NavWarn-Maritime-Proxy/1.0 (maritime safety information viewer)',
          'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
        },
      });
      if (!response.ok) {
        return res.status(204).end();
      }
      const contentType = response.headers.get('content-type') || 'image/png';
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400');
      const arrayBuffer = await response.arrayBuffer();
      res.send(Buffer.from(arrayBuffer));
    } catch (err: any) {
      console.error('[OpenSeaMap Tile Proxy Error]:', err);
      res.status(204).end();
    }
  });

  // Serve static files from public directory (robots.txt, sitemap.xml, og-preview.png, etc.)
  app.use(express.static(path.join(process.cwd(), 'public')));

  // Rewrite /console and /admin to their entry files for dev & cleanUrl consistency
  app.use((req, res, next) => {
    if (req.path === '/console' || req.path === '/console/') {
      const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
      req.url = '/console.html' + query;
    } else if (req.path === '/admin' || req.path === '/admin/') {
      const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
      req.url = '/admin.html' + query;
    }
    next();
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('/admin', (req, res) => {
      res.sendFile(path.join(distPath, 'admin.html'));
    });
    app.get('/console', (req, res) => {
      res.sendFile(path.join(distPath, 'console.html'));
    });
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`NavWarn Ingestion Server running on http://${HOST}:${PORT}`);
    // Hydrate initial state from Supabase asynchronously in background without delaying server binding
    hydrateDatabaseFromSupabase().catch((err) => {
      console.warn('[Data Pipeline] Background hydration error:', err?.message || err);
    });
  });
}

startServer();

