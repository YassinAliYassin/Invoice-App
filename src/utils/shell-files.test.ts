import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

function read(path: string) {
  return readFileSync(path, 'utf8');
}

describe('static shell files', () => {
  it('keeps the Cloudflare Pages SPA fallback', () => {
    const redirects = read('public/_redirects');
    expect(redirects).toMatch(/\/\*\s+\/index\.html\s+200/);
    // Cloudflare Pages strips `.html` with a 308, so rewriting `/terms` or
    // `/privacy` to `.html` causes an infinite redirect loop.
    expect(redirects).not.toMatch(/\/terms\s+\/terms\.html\s+200/);
    expect(redirects).not.toMatch(/\/privacy\s+\/privacy\.html\s+200/);
  });

  it('keeps Firebase Hosting legal-page rewrites ahead of the SPA fallback', () => {
    const hosting = JSON.parse(read('firebase.json')).hosting;
    const rewrites = hosting.rewrites as Array<{ source: string; destination: string }>;
    expect(rewrites.slice(0, 4)).toEqual([
      { source: '/terms', destination: '/terms.html' },
      { source: '/terms/', destination: '/terms.html' },
      { source: '/privacy', destination: '/privacy.html' },
      { source: '/privacy/', destination: '/privacy.html' },
    ]);
    expect(rewrites.at(-1)).toEqual({ source: '**', destination: '/index.html' });
  });

  it('sets security headers and a long cache for hashed assets', () => {
    const headers = read('public/_headers');
    expect(headers).toContain('X-Content-Type-Options: nosniff');
    expect(headers).toContain('Referrer-Policy: strict-origin-when-cross-origin');
    expect(headers).toContain('Permissions-Policy:');
    expect(headers).toContain("default-src 'self'");
    expect(headers).toContain("script-src 'self'");
    expect(headers).toContain("font-src 'self'");
    expect(headers).toContain("frame-ancestors 'none'");
    expect(headers).toContain('https://api.frankfurter.dev');
    expect(headers).not.toContain('fonts.googleapis.com');
    expect(headers).not.toContain('Access-Control-Allow-Origin');
    expect(headers).toContain('Cache-Control: public, max-age=31536000, immutable');
    expect(headers).toContain('/assets/*');
    expect(headers).toContain('/sw.js');
    expect(headers).toMatch(/\/sw\.js[\s\S]*max-age=0, must-revalidate/);
  });

  it('publishes robots.txt and a sitemap for the public site', () => {
    expect(read('public/robots.txt')).toContain('Sitemap: https://ziminvoice.com/sitemap.xml');
    expect(read('public/sitemap.xml')).toContain('https://ziminvoice.com/');
    expect(read('public/sitemap.xml')).toContain('https://ziminvoice.com/terms');
    expect(read('public/sitemap.xml')).toContain('https://ziminvoice.com/privacy');
    expect(read('public/sitemap.xml')).toContain('https://ziminvoice.com/services');
    expect(read('public/terms.html')).toContain('does not vet providers');
    expect(read('public/privacy.html')).toContain('shown only to signed-in users');
    expect(read('public/.well-known/security.txt')).toContain('mailto:info@ziminvoice.com');
    expect(read('public/privacy.html')).toContain('ziminvoice.com');
    expect(read('public/terms.html')).toContain('ziminvoice.com');
    expect(read('public/privacy.html')).not.toContain('ziminvoice.online');
    expect(read('public/terms.html')).not.toContain('Invoicestack');
  });

  it('includes link-preview tags and the canonical URL', () => {
    const html = read('index.html');
    expect(html).toContain('<title>ZimInvoice — Invoicing & Quotes for Zimbabwe Businesses</title>');
    expect(html).not.toContain('fonts.googleapis.com');
    expect(read('src/index.css')).not.toContain('fonts.googleapis.com');
    expect(read('src/main.tsx')).toContain("@fontsource/inter/latin-400.css");
    expect(html).toContain('name="description"');
    expect(html).toContain('rel="canonical" href="https://ziminvoice.com/"');
    expect(html).toContain('property="og:image" content="https://ziminvoice.com/og.png"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain('rel="icon"');
  });

  it('exposes the iPhone web-app tags and the navy theme', () => {
    const html = read('index.html');
    expect(html).toContain('viewport-fit=cover');
    expect(html).toContain('name="apple-mobile-web-app-capable" content="yes"');
    expect(html).toContain('name="mobile-web-app-capable" content="yes"');
    expect(html).toContain('name="apple-mobile-web-app-status-bar-style" content="default"');
    expect(html).toContain('name="apple-mobile-web-app-title" content="ZimInvoice"');
    expect(html).toContain('name="theme-color" content="#10243a"');
    expect(html).toContain('rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"');
  });

  it('ships crisp ZimInvoice home-screen icons', () => {
    expect(pngSize('public/apple-touch-icon.png')).toEqual({ width: 180, height: 180 });
    expect(pngSize('public/pwa-192.png')).toEqual({ width: 192, height: 192 });
    expect(pngSize('public/pwa-512.png')).toEqual({ width: 512, height: 512 });
    expect(pngSize('public/pwa-maskable-512.png')).toEqual({ width: 512, height: 512 });
    const script = read('scripts/generate-brand-assets.py');
    expect(script).toContain('#10243a');
    expect(script).toContain('#16a477');
    expect(script).toContain('"Z"');
  });
});

function pngSize(path: string) {
  const bytes = readFileSync(path);
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

describe('service worker leaves the API on the network', () => {
  it('denies /api navigation fallback and uses NetworkOnly', () => {
    const config = read('vite.config.ts');
    expect(config).toContain('navigateFallbackDenylist: [/^\\/api\\//, /^\\/_/, /^\\/privacy\\/?$/, /^\\/terms\\/?$/, /\\/[^/?]+\\.[^/]+$/]');
    expect(config).toContain("handler: 'NetworkOnly'");
    expect(config).toContain("url.pathname.startsWith('/api/')");
    expect(config).toContain("request.mode !== 'navigate'");
    expect(config).toContain('/api/auth/google/*');
    expect(config).toContain("theme_color: '#10243a'");
    expect(config).toContain("background_color: '#f4f7f8'");
    expect(config).toContain("display: 'standalone'");
    expect(config).toContain("start_url: '/'");
    expect(config).toContain("scope: '/'");
    expect(config).toContain("name: appName");
    expect(config).toContain("short_name: appName");
    expect(config).toContain("url: '/?create=invoice'");
    expect(config).toContain("url: '/?tab=invoices'");
    expect(config).toContain("url: '/?tab=clients'");
  });
});

describe('phone layout is an app shell', () => {
  it('uses a bottom tab bar and a more sheet instead of a hamburger drawer', () => {
    const app = read('src/App.tsx');
    expect(app).toContain('<MobileTabBar');
    expect(app).toContain('<MoreSheet');
    expect(app).not.toContain('Open menu');
    const css = read('src/index.css');
    expect(css).toContain('.mobile-tabbar');
    expect(css).toContain('.more-sheet');
  });
});

describe('heavy modules stay off the initial graph', () => {
  it('loads Firebase, PDF, and EmailJS with dynamic import', () => {
    const firebase = read('src/firebase.ts');
    expect(firebase).not.toMatch(/^import \{[\s\S]*?\} from ['"]firebase\//m);
    expect(firebase).toContain("import('./firebase-sdk')");

    const pdf = read('src/utils/pdf-text.ts');
    expect(pdf).not.toMatch(/from ['"]jspdf['"]/);
    expect(pdf).toContain("import('jspdf')");
    const templates = read('src/components/DocumentTemplates.tsx');
    expect(templates).not.toMatch(/from ['"]jspdf['"]/);
    expect(templates).not.toMatch(/from ['"]html2canvas['"]/);

    const email = read('src/utils/email-service.ts');
    expect(email).not.toMatch(/from ['"]@emailjs\/browser['"]/);
    expect(email).toContain("import('@emailjs/browser')");

    const app = read('src/App.tsx');
    expect(app).toContain('lazy(');
    expect(app).toContain("import('./components/AnalyticsModule')");
  });
});
