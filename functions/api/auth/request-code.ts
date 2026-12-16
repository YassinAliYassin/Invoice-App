import { CODE_TTL_MS, generateNumericCode, hashSecret, isRateLimited, MAX_CODES_PER_EMAIL_HOUR, MAX_CODES_PER_IP_HOUR } from '../../../src/utils/otp';
import { sendMail } from '../../_lib/email';
import { clientIp, json, type AccountEnv } from '../../_lib/http';

interface CountRow {
  n: number;
}

export async function onRequestPost(context: { request: Request; env: AccountEnv }): Promise<Response> {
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
  const emailCount = await env.DB.prepare(
    'SELECT COUNT(*) AS n FROM email_codes WHERE email = ? AND created_at > ?'
  )
    .bind(email, hourAgo)
    .first<CountRow>();
  const ipCount = ip
    ? await env.DB.prepare('SELECT COUNT(*) AS n FROM email_codes WHERE ip = ? AND created_at > ?')
        .bind(ip, hourAgo)
        .first<CountRow>()
    : { n: 0 };

  if (
    isRateLimited(Number(emailCount?.n || 0), MAX_CODES_PER_EMAIL_HOUR) ||
    isRateLimited(Number(ipCount?.n || 0), MAX_CODES_PER_IP_HOUR)
  ) {
    return json({ error: 'Too many codes. Wait an hour and try again.' }, 429);
  }

  const code = generateNumericCode();
  const codeHash = await hashSecret(env.AUTH_CODE_PEPPER, email, code);
  await env.DB.prepare(
    'INSERT INTO email_codes (id, email, code_hash, expires_at, attempts, created_at, ip) VALUES (?, ?, ?, ?, 0, ?, ?)'
  )
    .bind(crypto.randomUUID(), email, codeHash, now + CODE_TTL_MS, now, ip)
    .run();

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
