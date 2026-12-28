import type { ApiRequest, ApiResponse } from '../types.js';
import {
  getSupabaseClient,
  syncWarningsToSupabase,
  syncArtifactsToSupabase,
  syncGenerationsToSupabase,
  syncSourcesToSupabase,
} from '../../src/lib/supabaseServer.js';
import { INITIAL_SOURCES_REGISTRY, INITIAL_WARNINGS, INITIAL_GENERATIONS, INITIAL_ARTIFACTS } from '../../src/data/sourcesRegistry.js';
import { verifyAdminRequest } from '../../server/auth.js';
import { parseSupabaseSyncPayload } from './syncPayload.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  // Bearer-token APIs do not use browser cookies; omit credentialed CORS.
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,POST');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Accept-MD5, Content-Type, Date, X-Api-Version, Authorization'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const auth = await verifyAdminRequest(req);
  if (!auth.authorized) {
    return res.status(auth.status).json({
      error: auth.error,
      code: auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN',
    });
  }

  try {
    const client = getSupabaseClient();
    if (!client) {
      return res.status(400).json({
        error:
          'Supabase URL or API Key is missing in Cloudflare Worker secrets. Please set SUPABASE_URL and SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY in Cloudflare Worker secrets.',
      });
    }

    const body = req.body;
    const parsed = parseSupabaseSyncPayload(body, {
      warnings: [],
      artifacts: [],
      generations: [],
      sources: [],
    });
    if (parsed.ok === false) {
      return res.status(400).json({ error: parsed.error, code: 'INVALID_SYNC_PAYLOAD' });
    }
    const { warnings, artifacts, generations, sources } = parsed.payload;

    // Warnings are the only hard requirement (20261019/20 backend contract).
    const wRes = await syncWarningsToSupabase(warnings);

    // Optional legacy tables — NOT populated by the new backend; never fail the sync.
    const [aRes, gRes, sRes] = await Promise.allSettled([
      artifacts.length ? syncArtifactsToSupabase(artifacts) : Promise.resolve({ success: true }),
      generations.length ? syncGenerationsToSupabase(generations) : Promise.resolve({ success: true }),
      sources.length ? syncSourcesToSupabase(sources) : Promise.resolve({ success: true }),
    ]);

    if (!wRes.success) {
      console.error('[supabase/sync] warning sync failed:', wRes.error);
      return res.status(400).json({
        error: 'Warning sync failed. Check the server logs; the failure was recorded with full detail there.',
        counts: { warnings: wRes.insertedCount, geometries: wRes.childCounts.geometries },
      });
    }

    const soft = (p: PromiseSettledResult<any>) => (p.status === 'fulfilled' ? p.value.success : false);

    return res.status(200).json({
      success: true,
      synced: { warnings: true, artifacts: soft(aRes), generations: soft(gRes), sources: soft(sRes) },
      counts: {
        warnings: wRes.insertedCount,
        geometries: wRes.childCounts.geometries,
        artifacts: artifacts.length,
        generations: generations.length,
        sources: sources.length,
      },
    });
  } catch (err: any) {
    console.error('[supabase/sync] exception:', err?.message || err);
    return res.status(500).json({ error: 'Supabase manual sync failed with an unexpected server error.' });
  }
}
