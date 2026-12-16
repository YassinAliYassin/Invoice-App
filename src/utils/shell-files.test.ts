import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

function read(path: string) {
  return readFileSync(path, 'utf8');
}

describe('static shell files', () => {
  it('keeps the Cloudflare Pages SPA fallback', () => {
    expect(read('public/_redirects')).toMatch(/\/\*\s+\/index\.html\s+200/);
  });

  it('sets security headers and a long cache for hashed assets', () => {
    const headers = read('public/_headers');
    expect(headers).toContain('X-Content-Type-Options: nosniff');
    expect(headers).toContain('Referrer-Policy: strict-origin-when-cross-origin');
    expect(headers).toContain('Permissions-Policy:');
    expect(headers).toContain("Content-Security-Policy: frame-ancestors 'none'");
    expect(headers).toContain('Cache-Control: public, max-age=31536000, immutable');
    expect(headers).toContain('/assets/*');
    expect(headers).toContain('/sw.js');
    expect(headers).toMatch(/\/sw\.js[\s\S]*max-age=0, must-revalidate/);
  });

  it('publishes robots.txt and a sitemap for the public site', () => {
    expect(read('public/robots.txt')).toContain('Sitemap: https://ziminvoice.com/sitemap.xml');
    expect(read('public/sitemap.xml')).toContain('https://ziminvoice.com/');
  });

  it('includes link-preview tags and the canonical URL', () => {
    const html = read('index.html');
    expect(html).toContain('<title>ZimInvoice · ziminvoice.com</title>');
    expect(html).toContain('name="description"');
    expect(html).toContain('rel="canonical" href="https://ziminvoice.com/"');
    expect(html).toContain('property="og:image" content="https://ziminvoice.com/og.png"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain('rel="icon"');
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
