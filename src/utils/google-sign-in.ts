/** Copy and URL helpers for the Cloudflare Google sign-in button. */

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  google_not_configured:
    'Google sign-in is not available on this host yet. You can still sign in with email and password.',
  google_cancelled: 'Google sign-in was cancelled. You can try again or use an email code.',
  google_failed: 'Google sign-in did not finish. Please try again or use an email code.',
  google_unverified:
    'That Google account has not verified its email address. Use a verified Google email or an email code.',
};

export function messageForAuthError(code: string | null | undefined): string {
  if (!code) return '';
  return (
    AUTH_ERROR_MESSAGES[code] || 'Sign-in did not complete. Please try again or use an email code.'
  );
}

export function readAuthError(search: string): { code: string; message: string } | null {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const code = params.get('auth_error');
  if (!code) return null;
  return { code, message: messageForAuthError(code) };
}

export function locationWithoutAuthError(href: string): string {
  const url = new URL(href, 'https://ziminvoice.com');
  url.searchParams.delete('auth_error');
  const query = url.searchParams.toString();
  return `${url.pathname}${query ? `?${query}` : ''}${url.hash}`;
}

export function clearAuthErrorFromUrl(
  location: { href: string; search: string },
  history: { state: unknown; replaceState: (state: unknown, title: string, url?: string) => void }
): string {
  const found = readAuthError(location.search);
  if (!found) return '';
  history.replaceState(history.state, '', locationWithoutAuthError(location.href));
  return found.message;
}

/** Hide the button only when the server explicitly says Google is off. */
export function shouldShowGoogleButton(google: boolean | undefined): boolean {
  return google !== false;
}
