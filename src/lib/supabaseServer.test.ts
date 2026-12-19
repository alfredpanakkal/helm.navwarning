import { beforeEach, describe, expect, it, vi } from 'vitest';

const { rpc, from } = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({ rpc, from })),
}));

import { syncWarningsToSupabase } from './supabaseServer';

const warning = {
  canonical_id: 'NAVAREA XI 0001/26',
  navarea: 'XI',
  title: 'Test warning',
  status: 'active',
  raw_text: '',
  spatial: { geometries: [] },
} as any;

describe('syncWarningsToSupabase atomic RPC boundary', () => {
  beforeEach(() => {
    vi.stubEnv('SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('SUPABASE_SECRET_KEY', 'test-secret');
    rpc.mockReset();
    from.mockReset();
  });

  it('fails closed when the RPC resolves with a Supabase error', async () => {
    rpc.mockResolvedValue({ error: { message: 'transaction rejected' } });

    const result = await syncWarningsToSupabase([warning]);

    expect(result.success).toBe(false);
    expect(result.error).toContain('transaction rejected');
    expect(from).not.toHaveBeenCalled();
  });

  it('fails closed when the RPC throws', async () => {
    rpc.mockRejectedValue(new Error('network failure'));

    const result = await syncWarningsToSupabase([warning]);

    expect(result.success).toBe(false);
    expect(result.error).toContain('network failure');
    expect(from).not.toHaveBeenCalled();
  });

  it('counts a warning only after the atomic RPC succeeds', async () => {
    rpc.mockResolvedValue({ error: null });

    const result = await syncWarningsToSupabase([warning]);

    expect(result.success).toBe(true);
    expect(result.insertedCount).toBe(1);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(from).not.toHaveBeenCalled();
  });

  it('reports the successful prefix when a later warning RPC fails', async () => {
    rpc.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({
      error: { message: 'second warning rejected' },
    });

    const result = await syncWarningsToSupabase([
      warning,
      { ...warning, canonical_id: 'NAVAREA XI 0002/26', warning_id: 'NAVAREA XI 0002/26' },
    ]);

    expect(result.success).toBe(false);
    expect(result.insertedCount).toBe(1);
    expect(result.error).toContain('second warning rejected');
  });
});
