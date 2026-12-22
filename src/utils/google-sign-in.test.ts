import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearAuthErrorFromUrl,
  locationWithoutAuthError,
  messageForAuthError,
  readAuthError,
  shouldShowGoogleButton,
} from './google-sign-in';
import { hydrateCloudSession } from './account-sync';
import { getLocalSession } from './localAuth';

vi.mock('../context/BusinessContext', () => ({
  useBusiness: () => ({
    signUpWithEmail: vi.fn(),
    loginWithEmail: vi.fn(),
    loginWithGoogle: vi.fn(),
    resetPassword: vi.fn(),
    authLoading: false,
    cloudAuthAvailable: false,
    connectionMode: 'local',
    usingLocalAuth: true,
  }),
}));

import { AuthPage } from '../components/AuthPage';

class MemoryStorage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  key(index: number) {
    return [...this.map.keys()][index] ?? null;
  }
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}

describe('google-sign-in helpers', () => {
  it('maps known and unknown auth_error codes to friendly copy', () => {
    expect(messageForAuthError('google_not_configured')).toMatch(/not available on this host/i);
    expect(messageForAuthError('google_cancelled')).toMatch(/cancelled/i);
    expect(messageForAuthError('google_failed')).toMatch(/did not finish/i);
    expect(messageForAuthError('google_unverified')).toMatch(/verified its email/i);
    expect(messageForAuthError('something_else')).toMatch(/did not complete/i);
    expect(messageForAuthError('')).toBe('');
  });

  it('reads auth_error and cleans only that query parameter from the URL', () => {
    expect(readAuthError('?auth_error=google_cancelled&tab=invoices')).toEqual({
      code: 'google_cancelled',
      message: messageForAuthError('google_cancelled'),
    });
    expect(readAuthError('?tab=invoices')).toBeNull();

    expect(
      locationWithoutAuthError('https://ziminvoice.com/?auth_error=google_failed&foo=1#top')
    ).toBe('/?foo=1#top');
    expect(locationWithoutAuthError('https://ziminvoice.com/?auth_error=google_cancelled')).toBe(
      '/'
    );

    const replaceState = vi.fn();
    const msg = clearAuthErrorFromUrl(
      {
        href: 'https://ziminvoice.com/?auth_error=google_cancelled',
        search: '?auth_error=google_cancelled',
      },
      { state: { from: 'oauth' }, replaceState }
    );
    expect(msg).toMatch(/cancelled/i);
    expect(replaceState).toHaveBeenCalledWith({ from: 'oauth' }, '', '/');
  });

  it('hides the Google button only when the server explicitly reports providers.google === false', () => {
    expect(shouldShowGoogleButton(undefined)).toBe(true);
    expect(shouldShowGoogleButton(true)).toBe(true);
    expect(shouldShowGoogleButton(false)).toBe(false);
  });
});

describe('hydrateCloudSession', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: new MemoryStorage(),
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('restores a Google/email session from /api/auth/me and pulls remote books', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/auth/me') {
        return new Response(
          JSON.stringify({
            user: { id: 'u-google-1', email: 'ada@ziminvoice.com', displayName: 'Ada' },
            providers: { email: true, google: true },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === '/api/sync') {
        return new Response(
          JSON.stringify({ payload: { invoices: [{ id: 'inv-1' }] }, updatedAt: 123 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      throw new Error(`Unexpected fetch ${url}`);
    }) as typeof fetch;

    const session = await hydrateCloudSession();
    expect(session).toEqual({
      uid: 'u-google-1',
      email: 'ada@ziminvoice.com',
      displayName: 'Ada',
      emailVerified: true,
    });
    expect(getLocalSession()?.uid).toBe('u-google-1');
    expect(JSON.parse(localStorage.getItem('invoices_u-google-1') || '[]')).toEqual([
      { id: 'inv-1' },
    ]);
  });

  it('uploads browser books when the signed-in account is still empty', async () => {
    localStorage.setItem('clients_local_old', JSON.stringify([{ id: 'c1', name: 'Ada' }]));
    const puts: unknown[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/auth/me') {
        return new Response(
          JSON.stringify({
            user: { id: 'u-google-1', email: 'ada@ziminvoice.com', displayName: 'Ada' },
            providers: { email: true, google: false, password: true },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === '/api/sync' && (!init || !init.method || init.method === 'GET')) {
        return new Response(JSON.stringify({ payload: {}, updatedAt: 0 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === '/api/sync' && init?.method === 'PUT') {
        puts.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify({ ok: true, updatedAt: 5 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error(`Unexpected fetch ${url}`);
    }) as typeof fetch;

    await hydrateCloudSession();
    expect(puts).toHaveLength(1);
    expect(puts[0]).toMatchObject({ clients: [{ id: 'c1', name: 'Ada' }] });
    expect(JSON.parse(localStorage.getItem('clients_u-google-1') || '[]')).toEqual([
      { id: 'c1', name: 'Ada' },
    ]);
  });

  it('returns null gracefully when /api/auth/me returns SPA HTML instead of JSON', async () => {
    globalThis.fetch = vi.fn(async () => {
      return new Response('<!doctype html><html></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      });
    }) as typeof fetch;

    expect(await hydrateCloudSession()).toBeNull();
    expect(getLocalSession()).toBeNull();
  });
});

describe('AuthPage rendering', () => {
  it('renders Continue with Google alongside the Email Code form with an or divider and no stale Firebase/local-mode text', () => {
    const html = renderToStaticMarkup(React.createElement(AuthPage));
    expect(html).toContain('Continue with Google');
    expect(html).toContain('min-h-12');
    expect(html).toContain('>or<');
    expect(html).toContain('Sign up');
    expect(html).toContain('Log in');
    expect(html).toContain('Saved business records');
    expect(html).not.toContain('Running in local account mode');
    expect(html).not.toContain('Firebase Console');
    expect(html).not.toContain('Local mode');
  });

  it('hides the Google button and divider when providers.google is explicitly false', () => {
    const html = renderToStaticMarkup(
      React.createElement(AuthPage, { initialGoogleEnabled: false })
    );
    expect(html).not.toContain('Continue with Google');
    expect(html).not.toContain('>or<');
    expect(html).toContain('Log in');
    expect(html).toContain('Forgot password?');
    expect(html).toContain('href="/terms"');
    expect(html).toContain('href="/privacy"');
  });

  it('displays an inline error banner when redirected back with an auth error', () => {
    const msg = messageForAuthError('google_cancelled');
    const html = renderToStaticMarkup(React.createElement(AuthPage, { initialError: msg }));
    expect(html).toContain('role="alert"');
    expect(html).toContain('Google sign-in was cancelled.');
  });
});
