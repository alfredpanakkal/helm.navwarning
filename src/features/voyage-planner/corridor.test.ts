import { describe, expect, it } from 'vitest';
import { buildRouteCorridor } from './corridor';

describe('buildRouteCorridor', () => {
  it('creates two boundaries and a closed corridor polygon', () => {
    const corridor = buildRouteCorridor([{ lat: 10, lon: 140 }, { lat: 10, lon: 150 }], 60);
    expect(corridor.port).toHaveLength(2);
    expect(corridor.starboard).toHaveLength(2);
    expect(corridor.polygon[0]).toEqual(corridor.polygon.at(-1));
    expect(corridor.port[0].lat).toBeGreaterThan(10);
    expect(corridor.starboard[0].lat).toBeLessThan(10);
  });

  it('keeps dateline offsets in the same unwrapped chart frame', () => {
    const corridor = buildRouteCorridor([{ lat: 20, lon: 178 }, { lat: 20, lon: 182 }], 60);
    expect(corridor.port.every((point) => point.lon > 150 && point.lon < 210)).toBe(true);
    expect(corridor.starboard.every((point) => point.lon > 150 && point.lon < 210)).toBe(true);
  });

  it('returns finite coordinates at high latitudes', () => {
    const corridor = buildRouteCorridor([{ lat: 82, lon: -30 }, { lat: 83, lon: 10 }], 60);
    expect(corridor.polygon.every((point) => Number.isFinite(point.lat) && Number.isFinite(point.lon))).toBe(true);
  });

  it('rejects invalid or underspecified routes', () => {
    expect(buildRouteCorridor([{ lat: 0, lon: 0 }], 60).polygon).toEqual([]);
    expect(buildRouteCorridor([{ lat: 0, lon: 0 }, { lat: 1, lon: 1 }], 0).polygon).toEqual([]);
  });
});
