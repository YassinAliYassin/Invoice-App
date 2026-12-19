import {
  GOOGLE_OAUTH_TTL_SECONDS,
  codeChallengeS256,
  encodeOauthPayload,
  googleAuthUrl,
  googleCallbackUrl,
  googleConfigured,
  randomUrlSafe,
  redirectTo,
} from '../../../_lib/google';
import { googleOauthCookie, type AccountEnv } from '../../../_lib/http';

export async function onRequestGet(context: { request: Request; env: AccountEnv }): Promise<Response> {
  const url = new URL(context.request.url);
  if (!googleConfigured(context.env)) {
    return redirectTo(`${url.origin}/?auth_error=google_not_configured`);
  }

  const state = randomUrlSafe(32);
  const verifier = randomUrlSafe(32);
  const challenge = await codeChallengeS256(verifier);
  const location = googleAuthUrl({
    clientId: context.env.GOOGLE_CLIENT_ID!.trim(),
    redirectUri: googleCallbackUrl(url.origin),
    state,
    codeChallenge: challenge,
  });
  const cookie = googleOauthCookie(
    encodeOauthPayload({ state, verifier }),
    GOOGLE_OAUTH_TTL_SECONDS,
    context.request
  );
  return redirectTo(location, [cookie]);
}
