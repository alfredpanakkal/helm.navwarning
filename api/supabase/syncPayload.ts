import type {
  IngestionGeneration,
  NavWarning,
  RawArtifact,
  SourceRegistryItem,
} from '../../src/types.js';

export interface SupabaseSyncPayload {
  warnings: NavWarning[];
  artifacts: RawArtifact[];
  generations: IngestionGeneration[];
  sources: SourceRegistryItem[];
}

export type SupabaseSyncPayloadResult =
  | { ok: true; payload: SupabaseSyncPayload }
  | { ok: false; error: string };

type JsonRecord = Record<string, unknown>;

const ALLOWED_NAVAREA_CODES = new Set([
  'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X',
  'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI',
  'BALTIC',
]);

function isValidNavarea(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const code = value.trim().toUpperCase().replace(/^NAVAREA\\s+/, '').trim();
  return ALLOWED_NAVAREA_CODES.has(code);
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readArray<T>(
  body: JsonRecord,
  key: keyof SupabaseSyncPayload,
  fallback: T[],
): { value: T[]; error?: string } {
  const value = body[key];
  if (value === undefined) return { value: fallback };
  if (!Array.isArray(value)) return { value: fallback, error: `${key} must be an array.` };
  if (value.some((item) => !isRecord(item))) {
    return { value: fallback, error: `Every ${key} item must be an object.` };
  }
  return { value: value as T[] };
}

/**
 * Parses the shared sync request contract used by the Cloudflare Worker and
 * local Express runtime. Missing collections use the caller's explicit
 * fallback; supplied collections are validated and never silently replaced.
 */
export function parseSupabaseSyncPayload(
  body: unknown,
  defaults: SupabaseSyncPayload,
): SupabaseSyncPayloadResult {
  if (body === undefined) return { ok: true, payload: defaults };
  if (!isRecord(body)) return { ok: false, error: 'Sync payload must be a JSON object.' };

  const warnings = readArray<NavWarning>(body, 'warnings', defaults.warnings);
  const artifacts = readArray<RawArtifact>(body, 'artifacts', defaults.artifacts);
  const generations = readArray<IngestionGeneration>(body, 'generations', defaults.generations);
  const sources = readArray<SourceRegistryItem>(body, 'sources', defaults.sources);

  const invalid = [warnings, artifacts, generations, sources].find((result) => result.error);
  if (invalid?.error) return { ok: false, error: invalid.error };

  for (const [index, item] of warnings.value.entries()) {
    const warning = item as unknown as JsonRecord;
    const identifier = [warning.canonical_id, warning.source_warning_id, warning.warning_id]
      .find((value) => typeof value === 'string' && value.trim().length > 0);
    if (typeof identifier !== 'string' || identifier.length > 255) {
      return { ok: false, error: `warnings[${index}] must include a valid warning identifier (maximum 255 characters).` };
    }
    if (!isValidNavarea(warning.navarea)) {
      return { ok: false, error: `warnings[${index}].navarea must be one of NAVAREA I–XXI or NAVAREA BALTIC.` };
    }
    if (warning.raw_text !== undefined && typeof warning.raw_text !== 'string') {
      return { ok: false, error: `warnings[${index}].raw_text must be a string.` };
    }
    if (typeof warning.raw_text === 'string' && warning.raw_text.length > 100_000) {
      return { ok: false, error: `warnings[${index}].raw_text exceeds the 100,000 character limit.` };
    }
    if (warning.spatial !== undefined) {
      if (!isRecord(warning.spatial)) {
        return { ok: false, error: `warnings[${index}].spatial must be an object.` };
      }
      const geometries = warning.spatial.geometries;
      if (geometries !== undefined && (!Array.isArray(geometries) || geometries.some((geometry) => !isRecord(geometry)))) {
        return { ok: false, error: `warnings[${index}].spatial.geometries must be an array of objects.` };
      }
    }
  }

  return {
    ok: true,
    payload: {
      warnings: warnings.value,
      artifacts: artifacts.value,
      generations: generations.value,
      sources: sources.value,
    },
  };
}
