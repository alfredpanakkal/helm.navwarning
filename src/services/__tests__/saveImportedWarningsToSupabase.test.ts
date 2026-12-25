import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveImportedWarningsToSupabase } from '../api';

describe('saveImportedWarningsToSupabase', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  it('uses the authenticated Worker sync endpoint and returns its count', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      success: true,
      counts: { warnings: 2 },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));

    const result = await saveImportedWarningsToSupabase([
      { warning_id: 'NAVAREA XI 0001/26' } as any,
      { warning_id: 'NAVAREA XI 0002/26' } as any,
    ]);

    expect(result).toEqual({ success: true, insertedCount: 2 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/supabase/sync', expect.objectContaining({
      method: 'POST',
      body: expect.any(String),
    }));
    const request = fetchMock.mock.calls[0][1];
    expect(JSON.parse(request.body).warnings).toHaveLength(2);
  });

  it('preserves the partial count returned when a later warning fails', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      error: 'Warning sync failed',
      counts: { warnings: 1 },
    }), { status: 400, headers: { 'Content-Type': 'application/json' } }));

    const result = await saveImportedWarningsToSupabase([
      { warning_id: 'NAVAREA XI 0001/26' } as any,
      { warning_id: 'NAVAREA XI 0002/26' } as any,
    ]);

    expect(result).toEqual({
      success: false,
      insertedCount: 1,
      error: 'Warning sync failed',
    });
  });

  it('does not fall back to direct browser writes when the Worker rejects the request', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      error: 'Unauthorized',
    }), { status: 401, headers: { 'Content-Type': 'application/json' } }));

    const result = await saveImportedWarningsToSupabase([
      { warning_id: 'NAVAREA XI 0001/26' } as any,
    ]);

    expect(result.success).toBe(false);
    expect(result.error).toContain('Unauthorized');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
