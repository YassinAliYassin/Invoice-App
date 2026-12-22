import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

const appName = 'ZimInvoice';
const appDescription =
  'ZimInvoice — quotes, tax invoices, and payroll estimates for Zimbabwean businesses.';

export default defineConfig(() => {
  const plugins = [react(), tailwindcss()];
  if (process.env.VITEST !== 'true') {
    plugins.push(
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: null,
        includeAssets: [
          'favicon.ico',
          'favicon.png',
          'apple-touch-icon.png',
          'pwa-192.png',
          'pwa-512.png',
          'pwa-maskable-512.png',
          'og.png',
          'robots.txt',
          'sitemap.xml',
          'privacy.html',
          'terms.html',
        ],
        manifest: {
          name: appName,
          short_name: appName,
          description: appDescription,
          theme_color: '#10243a',
          background_color: '#f4f7f8',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          id: '/',
          lang: 'en',
          categories: ['business', 'finance', 'productivity'],
          shortcuts: [
            {
              name: 'New invoice',
              short_name: 'Invoice',
              url: '/?create=invoice',
              icons: [{ src: '/pwa-192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Invoices',
              short_name: 'Invoices',
              url: '/?tab=invoices',
              icons: [{ src: '/pwa-192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Customers',
              short_name: 'Customers',
              url: '/?tab=clients',
              icons: [{ src: '/pwa-192.png', sizes: '192x192', type: 'image/png' }],
            },
          ],
          icons: [
            { src: '/pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            {
              src: '/pwa-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          navigateFallback: 'index.html',
          // Never rewrite /api (auth, sync) or real files to the SPA shell.
          // The extension pattern is Workbox's own default; setting denylist replaces it.
          navigateFallbackDenylist: [/^\/api\//, /^\/_/, /^\/privacy\/?$/, /^\/terms\/?$/, /\/[^/?]+\.[^/]+$/],
          runtimeCaching: [
            {
              // Fetch and XHR to /api/* (including /api/auth/google/*) stay
              // NetworkOnly and are never cached. Full-page navigations are
              // excluded here and by navigateFallbackDenylist, so the browser
              // follows the Google 302 and stores the session cookie itself.
              urlPattern: ({ url, request }: { url: URL; request: Request }) =>
                url.pathname.startsWith('/api/') && request.mode !== 'navigate',
              handler: 'NetworkOnly',
            },
          ],
          globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest,txt,xml,woff,woff2}'],
          // PDF and Firebase load on demand. Leave them out of the precache
          // so the first visit is not busy downloading them.
          globIgnores: [
            '**/node_modules/**/*',
            'sw.js',
            'workbox-*.js',
            '**/pdf-*.js',
            '**/firebase-*.js',
          ],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        },
      })
    );
  }

  return {
    plugins,
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR can be disabled via DISABLE_HMR env var to prevent flickering during automated edits.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts', 'functions/**/*.test.ts'],
    },
    build: {
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        output: {
          manualChunks(id) {
            // Keep the Vite preload helper in its own file. Putting it in a
            // heavy chunk makes the browser download that chunk on startup.
            if (id.includes('preload-helper')) return 'preload-helper';
            if (id.includes('node_modules/firebase/') || id.includes('node_modules/@firebase/')) {
              return 'firebase';
            }
            if (
              id.includes('node_modules/jspdf') ||
              id.includes('node_modules/html2canvas') ||
              id.includes('node_modules/canvg') ||
              id.includes('node_modules/dompurify') ||
              id.includes('node_modules/fflate') ||
              id.includes('node_modules/fast-png')
            ) {
              return 'pdf';
            }
            if (id.includes('node_modules/@emailjs/')) {
              return 'email';
            }
            if (id.includes('node_modules/react-dom') || /node_modules\/react\//.test(id)) {
              return 'react';
            }
            if (id.includes('node_modules/lucide-react')) {
              return 'icons';
            }
          },
        },
      },
    },
  };
});
