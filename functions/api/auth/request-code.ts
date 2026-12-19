import { CODE_TTL_MS, generateNumericCode, hashSecret, isRateLimited, MAX_CODES_PER_EMAIL_HOUR, MAX_CODES_PER_IP_HOUR } from '../../../src/utils/otp';
import { sendMail } from '../../_lib/email';
import { clientIp, json, type AccountEnv } from '../../_lib/http';

export async function onRequestPost(context: { request: Request; env: AccountEnv }): Promise<Response> {
  try {
    return await sendSignInCode(context);
  } catch (error) {
    console.error(error);
    return json({ error: 'The sign-in code could not be sent. Try again in a moment.' }, 500);
  }
}

async function sendSignInCode(context: { request: Request; env: AccountEnv }): Promise<Response> {
  const { request, env } = context;
  if (!env.DB || !env.AUTH_CODE_PEPPER) {
    return json({ error: 'Email sign-in is not configured on this host yet.' }, 503);
  }

  let body: { email?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Enter an email address.' }, 400);
  }
  const email = String(body.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: 'Enter a valid email address.' }, 400);
  }

  const now = Date.now();
  const hourAgo = now - 60 * 60 * 1000;
  const ip = clientIp(request).slice(0, 80);
  const code = generateNumericCode();
  const codeHash = await hashSecret(env.AUTH_CODE_PEPPER, email, code);
  const codeId = crypto.randomUUID();
  // Insert first so two requests at once cannot both pass the same count.
  await env.DB.prepare(
    'INSERT INTO email_codes (id, email, code_hash, expires_at, attempts, created_at, ip) VALUES (?, ?, ?, ?, 0, ?, ?)'
  )
    .bind(codeId, email, codeHash, now + CODE_TTL_MS, now, ip)
    .run();

  const emailRows = await env.DB.prepare(
    'SELECT id FROM email_codes WHERE email = ? AND created_at > ? ORDER BY created_at ASC, id ASC'
  )
    .bind(email, hourAgo)
    .all<{ id: string }>();
  const ipRows = ip
    ? await env.DB.prepare(
        'SELECT id FROM email_codes WHERE ip = ? AND created_at > ? ORDER BY created_at ASC, id ASC'
      )
        .bind(ip, hourAgo)
        .all<{ id: string }>()
    : { results: [] as { id: string }[] };

  const emailRank = (emailRows.results || []).findIndex((row) => row.id === codeId);
  const ipRank = (ipRows.results || []).findIndex((row) => row.id === codeId);
  if (
    isRateLimited(emailRank, MAX_CODES_PER_EMAIL_HOUR) ||
    (ip && ipRank >= 0 && isRateLimited(ipRank, MAX_CODES_PER_IP_HOUR))
  ) {
    await env.DB.prepare('DELETE FROM email_codes WHERE id = ?').bind(codeId).run();
    return json({ error: 'Too many codes. Wait an hour and try again.' }, 429);
  }

  try {
    await sendMail(env, {
      to: email,
      subject: 'Your ZimInvoice sign-in code',
      text: `Your ZimInvoice code is ${code}. It expires in 10 minutes. If you did not ask for it, ignore this email.`,
    });
  } catch (error) {
    console.error(error);
    return json({ error: 'The code could not be emailed. Check the email provider setup.' }, 502);
  }

  return json({ ok: true });
}
