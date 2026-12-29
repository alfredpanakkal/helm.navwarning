/**
 * Cloudflare Worker API handler: Unified Basemap/Overlay Tile Proxy
 *
 * Serves OpenStreetMap and OpenSeaMap tiles from a single function so the
 * Worker exposes one consolidated route for both tile providers.
 * The Worker rewrites the existing public tile URL shapes locally:
 *
 *   /api/tiles/osm/:z/:x/:y          -> /api/tiles?provider=osm&z=...&x=...&y=...
 *   /api/tiles/openseamap/:z/:x/:y   -> /api/tiles?provider=openseamap&z=...&x=...&y=...
 *
 * The public tile URL shapes remain compatible with existing map layers.
 */

import type { ApiRequest, ApiResponse } from '../types.js';

const TILE_PROVIDERS = ['osm', 'openseamap'] as const;
type TileProvider = typeof TILE_PROVIDERS[number];

// OSM tile policy: a clear, unique User-Agent naming the app with a contact URL.
const UPSTREAM_UA_HEADERS = {
  'User-Agent': 'Helm.Warning/1.0 (+https://navarea.helmology.com)',
  'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
};

export default async function handler(req: ApiRequest, res: ApiResponse) {
  // CORS Headers
  // Keep wildcard CORS responses non-credentialed.
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'X-Requested-With, Accept, Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    let { provider, z, x, y } = req.query as Record<string, string>;

    // Fallback parsing from the original URL if query params are missing
    if (!provider) {
      const match = req.url?.match(/\/api\/tiles\/(osm|openseamap)\//);
      if (match) provider = match[1];
    }

    if (!provider || !TILE_PROVIDERS.includes(provider as TileProvider)) {
      return res.status(400).json({
        error: `Unknown tile provider '${provider}'. Allowed providers: ${TILE_PROVIDERS.join(', ')}`,
        code: 'UNKNOWN_TILE_PROVIDER',
      });
    }

    if (!z || !x || !y || !/^\d+$/.test(z) || !/^\d+$/.test(x) || !/^\d+$/.test(y)) {
      return res.status(400).json({
        error: 'Tile coordinates z, x, and y must be non-negative integers.',
        code: 'INVALID_TILE_COORDINATES',
      });
    }

    const zoom = parseInt(z, 10);
    const tileX = parseInt(x, 10);
    const tileY = parseInt(y, 10);

    let upstreamResponse: Response;
    let missingTileIsNoContent = false;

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

    if (provider === 'osm') {
      // OSM tile policy: use the canonical host exactly, identify the app, and
      // keep the browser Referer end-to-end through the proxy.
      const osmUrl = `https://tile.openstreetmap.org/${zoom}/${tileX}/${tileY}.png`;
      const osmHeaders: Record<string, string> = { ...UPSTREAM_UA_HEADERS };
      const referer = req.headers && (req.headers['referer'] || req.headers['referrer']);
      if (typeof referer === 'string' && referer.length > 0) {
        osmHeaders['Referer'] = referer;
      }
      upstreamResponse = await fetch(osmUrl, { headers: osmHeaders });
    } else {
      missingTileIsNoContent = true;
      const seamarkUrl = `https://tiles.openseamap.org/seamark/${zoom}/${tileX}/${tileY}.png`;
      upstreamResponse = await fetch(seamarkUrl, { headers: UPSTREAM_UA_HEADERS });
    }

    if (!upstreamResponse.ok) {
      // OpenSeaMap seamark tiles are overlays: a missing upstream tile (404)
      // must be a transparent no-content response, not an error — same as the
      // previous dedicated proxy.
      if (missingTileIsNoContent) {
        return res.status(204).end();
      }
      return res.status(upstreamResponse.status).send(upstreamResponse.statusText);
    }

    const contentType = upstreamResponse.headers.get('content-type') || 'image/png';
    res.setHeader('Content-Type', contentType);
    // OSM tiles: 7-day cache per the OSMF tile policy. OpenSeaMap keeps its
    // existing one-day policy.
    res.setHeader('Cache-Control', provider === 'osm'
      ? 'public, max-age=604800, s-maxage=604800'
      : 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800');

    const arrayBuffer = await upstreamResponse.arrayBuffer();
    return res.status(200).send(Buffer.from(arrayBuffer));
  } catch (err: any) {
    console.error('[Tile Proxy Error]:', err);
    // OpenSeaMap proxy failures degrade to empty overlays; others fail loudly.
    if ((req.query as Record<string, string>).provider === 'openseamap') {
      return res.status(204).end();
    }
    return res.status(500).send('Tile proxy error');
  }
}
