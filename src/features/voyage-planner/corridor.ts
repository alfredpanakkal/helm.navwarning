import type { Position } from './types';

const EARTH_RADIUS_NM = 3440.065;

export interface RouteCorridor {
  port: Position[];
  starboard: Position[];
  polygon: Position[];
}

function normalizeLongitude(lon: number): number {
  return ((lon + 180) % 360 + 360) % 360 - 180;
}

function unwrapNear(lon: number, reference: number): number {
  let value = normalizeLongitude(lon);
  while (value - reference > 180) value -= 360;
  while (value - reference < -180) value += 360;
  return value;
}

function bearingBetween(from: Position, to: Position): number {
  const rad = Math.PI / 180;
  const lat1 = from.lat * rad;
  const lat2 = to.lat * rad;
  const deltaLon = (to.lon - from.lon) * rad;
  const y = Math.sin(deltaLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2)
    - Math.sin(lat1) * Math.cos(lat2) * Math.cos(deltaLon);
  return Math.atan2(y, x);
}

function offsetPoint(point: Position, bearing: number, distanceNm: number): Position {
  const angularDistance = distanceNm / EARTH_RADIUS_NM;
  const lat1 = point.lat * Math.PI / 180;
  const lon1 = point.lon * Math.PI / 180;
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angularDistance)
    + Math.cos(lat1) * Math.sin(angularDistance) * Math.cos(bearing),
  );
  const lon2 = lon1 + Math.atan2(
    Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(lat1),
    Math.cos(angularDistance) - Math.sin(lat1) * Math.sin(lat2),
  );
  const rawLon = lon2 * 180 / Math.PI;
  return {
    lat: lat2 * 180 / Math.PI,
    lon: unwrapNear(rawLon, point.lon),
  };
}

/** Builds a geodesic offset corridor around the supplied chart-frame route samples. */
export function buildRouteCorridor(samples: Position[], halfWidthNm: number): RouteCorridor {
  if (samples.length < 2 || !Number.isFinite(halfWidthNm) || halfWidthNm <= 0) {
    return { port: [], starboard: [], polygon: [] };
  }

  const port: Position[] = [];
  const starboard: Position[] = [];
  for (let index = 0; index < samples.length; index += 1) {
    const previous = samples[Math.max(0, index - 1)];
    const next = samples[Math.min(samples.length - 1, index + 1)];
    const bearing = bearingBetween(previous, next);
    const source = samples[index];
    const portPoint = offsetPoint(source, bearing - Math.PI / 2, halfWidthNm);
    const starboardPoint = offsetPoint(source, bearing + Math.PI / 2, halfWidthNm);
    if (![portPoint.lat, portPoint.lon, starboardPoint.lat, starboardPoint.lon].every(Number.isFinite)) {
      return { port: [], starboard: [], polygon: [] };
    }
    port.push(portPoint);
    starboard.push(starboardPoint);
  }

  const polygon = [...port, ...starboard.slice().reverse(), port[0]];
  return { port, starboard, polygon };
}
