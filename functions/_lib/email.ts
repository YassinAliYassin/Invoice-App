/**
 * Pluggable outbound email. The API key stays in a Cloudflare secret, never in the repo.
 *
 * EMAIL_PROVIDER:
 *   log        prints the message to the function log (local wrangler only)
 *   resend     POST https://api.resend.com/emails with EMAIL_API_KEY
 *   postmark   POST https://api.postmarkapp.com/email with EMAIL_API_KEY
 *   http       POST EMAIL_API_URL with Authorization: Bearer EMAIL_API_KEY
 *              JSON body: { to, from, subject, text }
 */

export interface MailEnv {
  EMAIL_PROVIDER?: string;
  EMAIL_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_API_URL?: string;
}

export async function sendMail(
  env: MailEnv,
  message: { to: string; subject: string; text: string }
): Promise<void> {
  const provider = (env.EMAIL_PROVIDER || 'log').trim().toLowerCase();
  const from = env.EMAIL_FROM || 'ZimInvoice <noreply@example.com>';

  if (provider === 'log') {
    console.info(`[email:log] to=${message.to} subject=${message.subject}\n${message.text}`);
    return;
  }

  const key = env.EMAIL_API_KEY || '';
  if (!key) {
    throw new Error('EMAIL_API_KEY is not set.');
  }

  if (provider === 'resend') {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from, to: [message.to], subject: message.subject, text: message.text }),
    });
    if (!response.ok) throw new Error(`Email provider returned ${response.status}.`);
    return;
  }

  if (provider === 'postmark') {
    const response = await fetch('https://api.postmarkapp.com/email', {
      method: 'POST',
      headers: {
        'X-Postmark-Server-Token': key,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        From: from,
        To: message.to,
        Subject: message.subject,
        TextBody: message.text,
      }),
    });
    if (!response.ok) throw new Error(`Email provider returned ${response.status}.`);
    return;
  }

  if (provider === 'http') {
    if (!env.EMAIL_API_URL) throw new Error('EMAIL_API_URL is not set.');
    const response = await fetch(env.EMAIL_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ to: message.to, from, subject: message.subject, text: message.text }),
    });
    if (!response.ok) throw new Error(`Email provider returned ${response.status}.`);
    return;
  }

  throw new Error(`Unknown EMAIL_PROVIDER "${provider}".`);
}
