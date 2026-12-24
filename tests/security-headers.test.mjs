import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import worker, { securityHeaders } from '../cloudflare/security-headers.mjs';

test('adds seven security headers to success, error and redirect responses, preserving origin content', async () => {
  const originalFetch = globalThis.fetch;
  try {
    for (const status of [200, 404, 500, 301]) {
      globalThis.fetch = async () => new Response('origin content', {
        status, headers: { 'Content-Type': 'text/html', Location: '/destination', 'X-Frame-Options': 'SAMEORIGIN' }
      });
      const response = await worker.fetch(new Request('https://www.sujeetkhadka.com.np/'));
      assert.equal(response.status, status);
      assert.equal(await response.text(), 'origin content');
      assert.equal(response.headers.get('Location'), '/destination');
      assert.equal(response.headers.get('Content-Type'), 'text/html');
      assert.equal(Object.keys(securityHeaders).length, 7);
      assert.equal(response.headers.get('Strict-Transport-Security'), 'max-age=31536000; includeSubDomains');
      assert.equal(response.headers.get('Cross-Origin-Opener-Policy'), 'same-origin');
      for (const [name, value] of Object.entries(securityHeaders)) assert.equal(response.headers.get(name), value);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('HTTP redirects directly to HTTPS preserving path and query without calling origin', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => { throw Error('Must not call insecure origin'); };
  try {
    const response = await worker.fetch(new Request('http://sujeetkhadka.com.np/work?q=design'));
    assert.equal(response.status, 308);
    assert.equal(response.headers.get('Location'), 'https://sujeetkhadka.com.np/work?q=design');
    assert.equal(response.headers.get('X-Frame-Options'), 'DENY');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('an origin connection failure still returns all seven headers without exposing error details', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('private origin connection details'); };
  try {
    const response = await worker.fetch(new Request('https://www.sujeetkhadka.com.np/'));
    assert.equal(response.status, 502);
    for (const [name, value] of Object.entries(securityHeaders)) assert.equal(response.headers.get(name), value);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.doesNotMatch(await response.text(), /private origin/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('CSP blocks embedding and inline executable scripts while allowing site dependencies', () => {
  const csp = securityHeaders['Content-Security-Policy'];
  assert.ok(csp.includes("frame-ancestors 'none'"));
  assert.ok(csp.includes("object-src 'none'"));
  const scripts = csp.split('; ').find(value => value.startsWith('script-src '));
  assert.ok(!scripts.includes("'unsafe-inline'"));
  assert.ok(!scripts.includes("'unsafe-eval'"));
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const bareInlineScripts = [...html.matchAll(/<script\s*>([\s\S]*?)<\/script>/gi)];
  assert.equal(bareInlineScripts.length, 1);
  assert.match(bareInlineScripts[0][1], /window\.dataLayer/);
  const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(([, attributes]) => !/\bsrc=|type="application\/ld\+json"/.test(attributes));
  assert.equal(inline.length, 4);
  for (const [, , script] of inline) {
    const hash = createHash('sha256').update(script.replaceAll('\r\n', '\n')).digest('base64');
    assert.ok(scripts.includes(`'sha256-${hash}'`), 'Every executable inline bootstrap needs its exact CSP hash');
  }
  assert.match(html, /src="assets\/js\/portfolio\.bundle\.js(?:\?[^"\s]+)?"/);
  const connections = csp.split('; ').find(value => value.startsWith('connect-src '));
  assert.ok(connections.includes('https://www.gstatic.com/firebasejs/13.0.0/'));
  assert.ok(!connections.includes('https://www.gstatic.com '), 'Only the pinned Firebase source-map path is permitted');
  assert.ok(csp.includes('wss://*.asia-southeast1.firebasedatabase.app'));
  assert.ok(csp.includes('https://www.googletagmanager.com'));
  assert.ok(csp.includes('https://*.google-analytics.com'));
  assert.ok(securityHeaders['Permissions-Policy'].includes('geolocation=(self)'));
});

test('preserved source websites download as non-crawlable text while other downloads remain noindex', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('preserved content', { headers:{ 'Content-Type':'text/html' } });
  try {
    for (const path of ['/Blogpage', '/Blogpage/Blogpage/index.html', '/%42logpage/index.html', '/archive/legacy-homepage.html',
      '/assets/documents/blog/source-pages/index.html']) {
      const response = await worker.fetch(new Request(`https://www.sujeetkhadka.com.np${path}`));
      assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow', path);
      assert.equal(response.headers.get('Content-Type'), 'text/plain; charset=utf-8', path);
      assert.equal(response.headers.get('Content-Disposition'), 'attachment', path);
      assert.equal(await response.text(), 'preserved content');
      assert.equal(response.status, 200);
    }
    const download = await worker.fetch(new Request('https://www.sujeetkhadka.com.np/assets/documents/blog/original-blog-source.zip'));
    assert.equal(download.headers.get('X-Robots-Tag'), 'noindex, follow');
    assert.equal(download.headers.get('Content-Disposition'), null);
    for (const path of ['/', '/blog/', '/blog/carrom-karrom/', '/blog/archive/', '/docs/sujeet-khadka-cv-2026.pdf', '/docs/Sujeet_Khadka_Resume.pdf', '/archive-work/']) {
      const response = await worker.fetch(new Request(`https://www.sujeetkhadka.com.np${path}`));
      assert.equal(response.headers.get('X-Robots-Tag'), null, path);
    }
  } finally { globalThis.fetch = originalFetch; }
});

test('the prepared policy also allows the shipped welcome scripts for cached HTML', () => {
  const bootstrap = JSON.parse(readFileSync(new URL('./fixtures/loader-bootstrap-20261125.json', import.meta.url), 'utf8')).source;
  const hash = createHash('sha256').update(bootstrap).digest('base64');
  const scripts = securityHeaders['Content-Security-Policy'].split('; ').find(rule => rule.startsWith('script-src ')).split(' ');
  assert.ok(scripts.includes(`'sha256-${hash}'`));
  assert.ok(scripts.includes("'sha256-gI7tXPVkwIT+S1ZoTJOHzjZZ17vzmSjZ15I6H6wBSJA='"));
  assert.ok(scripts.includes("'sha256-g4AwWhrrfsuZ9/KA37JjT1b28V4ouxd9+Pi/I/53IeE='"));
  assert.ok(scripts.includes("'sha256-X5k3EXYlife5UjjnN5nzOK8VaeWiqAhXmaRDj/vILu0='"));
});

test('Cloudflare edge-injected analytics can load and report through its specific origins', () => {
  const policy = securityHeaders['Content-Security-Policy'].split('; ');
  const scripts = policy.find(rule => rule.startsWith('script-src ')).split(' ');
  const connections = policy.find(rule => rule.startsWith('connect-src ')).split(' ');
  const injectedBeacon = new URL('https://static.cloudflareinsights.com/beacon.min.js/vce701823e78c4301a35b7e07294d87301792088814092');
  const collector = new URL('https://cloudflareinsights.com/cdn-cgi/rum');
  assert.ok(scripts.includes(injectedBeacon.origin));
  assert.ok(connections.includes(collector.origin));
  assert.ok(connections.includes("'self'"), 'Proxied Cloudflare reports can use same-origin /cdn-cgi/rum');
  for (const sources of [scripts, connections]) {
    assert.ok(!sources.includes('*'));
    assert.ok(!sources.includes('https:'));
    assert.ok(!sources.includes('https://*.cloudflareinsights.com'));
  }
});
