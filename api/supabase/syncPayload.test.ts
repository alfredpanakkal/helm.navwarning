import { describe, expect, it } from 'vitest';
import { parseSupabaseSyncPayload } from './syncPayload';

const defaults = {
  warnings: [{ warning_id: 'NAVAREA XI 0001/26' }] as any[],
  artifacts: [] as any[],
  generations: [] as any[],
  sources: [] as any[],
};

describe('parseSupabaseSyncPayload', () => {
  it('uses the submitted warning list instead of the local in-memory fallback', () => {
    const submitted = [{ warning_id: 'NAVAREA XI 0002/26', navarea: 'XI', raw_text: 'TEST' }];
    const result = parseSupabaseSyncPayload({ warnings: submitted }, defaults);

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.payload.warnings).toEqual(submitted);
  });

  it('uses defaults only when no payload is supplied', () => {
    const result = parseSupabaseSyncPayload(undefined, defaults);

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.payload.warnings).toBe(defaults.warnings);
  });

  it('rejects null and other non-object payloads', () => {
    expect(parseSupabaseSyncPayload(null, defaults)).toMatchObject({ ok: false });
    expect(parseSupabaseSyncPayload('invalid', defaults)).toMatchObject({ ok: false });
  });

  it('rejects non-array warning collections', () => {
    expect(parseSupabaseSyncPayload({ warnings: {} }, defaults)).toMatchObject({ ok: false });
  });

  it('rejects warnings without a usable identifier', () => {
    expect(parseSupabaseSyncPayload({ warnings: [{ title: 'No id' }] }, defaults)).toMatchObject({ ok: false });
  });

  it('rejects malformed raw text and geometry containers', () => {
    expect(parseSupabaseSyncPayload({
      warnings: [{ warning_id: 'NAVAREA XI 0002/26', navarea: 'XI', raw_text: 42 }],
    }, defaults)).toMatchObject({ ok: false });
    expect(parseSupabaseSyncPayload({
      warnings: [{ warning_id: 'NAVAREA XI 0002/26', navarea: 'XI', spatial: { geometries: {} } }],
    }, defaults)).toMatchObject({ ok: false });
  });

  it('rejects a warning without NAVAREA metadata', () => {
    expect(parseSupabaseSyncPayload({
      warnings: [{ warning_id: 'NAVAREA XI 0002/26', raw_text: 'TEST' }],
    }, defaults)).toMatchObject({ ok: false, error: expect.stringContaining('navarea') });
  });

  it('rejects an unknown NAVAREA instead of accepting an invented region', () => {
    expect(parseSupabaseSyncPayload({
      warnings: [{ warning_id: 'NAVAREA XI 0002/26', navarea: 'ATLANTIC' }],
    }, defaults)).toMatchObject({ ok: false, error: expect.stringContaining('navarea') });
  });
});
