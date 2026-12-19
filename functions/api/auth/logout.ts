import { hashSecret } from '../../../src/utils/otp';
import { clearSessionCookie, json, readCookie, type AccountEnv } from '../../_lib/http';

export async function onRequestPost(context: { request: Request; env: AccountEnv }): Promise<Response> {
  const { request, env } = context;
  if (env.DB && env.AUTH_CODE_PEPPER) {
    const token = readCookie(request, 'ziminvoice_session');
    if (token) {
      const tokenHash = await hashSecret(env.AUTH_CODE_PEPPER, token);
      await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    }
  }
  return json({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie(request) });
}
