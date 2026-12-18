import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const origin = 'http://127.0.0.1:8787';
const server = spawn('npx', [
  'wrangler@4',
  'dev',
  '--ip',
  '127.0.0.1',
  '--port',
  '8787',
  '--log-level',
  'error'
], {
  stdio: ['ignore', 'pipe', 'pipe'],
  env: process.env,
  detached: process.platform !== 'win32'
});

let serverOutput = '';
server.stdout.on('data', (chunk) => { serverOutput += chunk.toString(); });
server.stderr.on('data', (chunk) => { serverOutput += chunk.toString(); });

async function fetchWithTimeout(url, timeoutMs = 10000) {
  return fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
}

async function waitForServer() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (server.exitCode !== null) {
      throw new Error('Wrangler preview exited before becoming ready:\n' + serverOutput);
    }
    try {
      const response = await fetchWithTimeout(origin + '/robots.txt', 1500);
      if (response.ok) return;
    } catch {
      // The local Worker is still starting or the readiness request timed out.
    }
    await delay(1000);
  }
  throw new Error('Wrangler preview did not become ready within 40 seconds:\n' + serverOutput);
}

function getRobotsMeta(html) {
  const match = html.match(/<meta\s+name="robots"\s+content="([^"]+)"/i);
  return match ? match[1] : null;
}

try {
  await waitForServer();
  console.log('Local Cloudflare Worker preview is ready.');

  const sitemapResponse = await fetchWithTimeout(origin + '/sitemap.xml');
  assert.equal(sitemapResponse.status, 200, 'Local Worker must serve sitemap.xml');
  const sitemap = await sitemapResponse.text();
  const warningMatch = sitemap.match(/<loc>https:\/\/navarea\.helmology\.com(\/navarea\/[^<]+\/warning\/\d+-\d+)<\/loc>/);
  assert.ok(warningMatch, 'Build must generate at least one prerendered warning URL for the static-route smoke test');
  console.log('Sitemap loaded; testing generated warning route ' + warningMatch[1]);

  const warningPath = warningMatch[1];
  const staticResponse = await fetchWithTimeout(origin + warningPath);
  assert.equal(staticResponse.status, 200, 'Prerendered warning route must return HTTP 200');
  const staticHtml = await staticResponse.text();
  assert.equal(
    getRobotsMeta(staticHtml)?.toLowerCase().replace(/\s/g, ''),
    'index,follow',
    'Prerendered warning route must be indexable'
  );
  assert.equal(
    staticHtml.match(/<link\s+rel="canonical"\s+href="([^"]+)"/i)?.[1],
    'https://navarea.helmology.com' + warningPath,
    'Prerendered warning route must keep its self-referencing production canonical'
  );
  assert.match(staticHtml, /Original bulletin text/i, 'Prerendered warning route must contain the bulletin section');
  assert.match(staticHtml, /Warning record details/i, 'Prerendered warning route must contain warning metadata');
  console.log('Prerendered warning route returned indexable HTML.');

  const fallbackResponse = await fetchWithTimeout(origin + '/navarea/XXI/warning/99999999-99?preview=fallback');
  assert.equal(fallbackResponse.status, 200, 'A non-prerendered warning route must use the dynamic shell');
  const fallbackHtml = await fallbackResponse.text();
  assert.equal(
    getRobotsMeta(fallbackHtml)?.toLowerCase().replace(/\s/g, ''),
    'noindex,follow',
    'Dynamic warning shell must remain noindex'
  );
  assert.equal(
    fallbackHtml.match(/<link\s+rel="canonical"\s+href="([^"]+)"/i)?.[1],
    'https://navarea.helmology.com/warning-shell',
    'Dynamic shell must retain its own canonical'
  );

  console.log('Worker preview smoke passed: static warning HTML is indexable and missing warnings use the noindex shell.');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (server.pid && process.platform !== 'win32') {
    try { process.kill(-server.pid, 'SIGTERM'); } catch { /* already stopped */ }
  } else {
    server.kill('SIGTERM');
  }
}
