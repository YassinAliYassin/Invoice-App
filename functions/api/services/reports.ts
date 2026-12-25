import type { D1Database } from '../../_lib/http';
import {
  enforceRateLimit,
  json,
  MAX_REPORTS_PER_HOUR,
  parseReportWrite,
  readJsonBody,
  REPORT_RATE_SQL,
  requireMutationOrigin,
  requireViewer,
  withServicesDb,
  type ServicesContext,
} from '../../_lib/services';

async function targetExists(
  db: D1Database,
  targetType: 'listing' | 'request' | 'offer',
  targetId: string
): Promise<boolean> {
  if (targetType === 'listing') {
    const row = await db
      .prepare(`SELECT id FROM service_listings WHERE id = ? AND status != 'removed'`)
      .bind(targetId)
      .first<{ id: string }>();
    return Boolean(row);
  }
  if (targetType === 'request') {
    const row = await db
      .prepare(`SELECT id FROM service_requests WHERE id = ? AND status != 'removed'`)
      .bind(targetId)
      .first<{ id: string }>();
    return Boolean(row);
  }
  const row = await db
    .prepare(
      `SELECT o.id FROM service_offers o
       JOIN service_requests r ON r.id = o.request_id
       WHERE o.id = ? AND r.status != 'removed'`
    )
    .bind(targetId)
    .first<{ id: string }>();
  return Boolean(row);
}

export async function onRequestPost(context: ServicesContext): Promise<Response> {
  const blocked = requireMutationOrigin(context.request);
  if (blocked) return blocked;
  const viewer = await requireViewer(context.request, context.env);
  if (viewer instanceof Response) return viewer;
  const body = await readJsonBody(context.request);
  if (body instanceof Response) return body;
  const parsed = parseReportWrite(body);
  if (parsed instanceof Response) return parsed;

  return withServicesDb(context.env, async (db) => {
    if (!(await targetExists(db, parsed.target_type, parsed.target_id))) {
      return json({ error: 'That item could not be found.' }, 404);
    }
    const now = Date.now();
    const limited = await enforceRateLimit(
      db,
      REPORT_RATE_SQL,
      viewer.id,
      MAX_REPORTS_PER_HOUR,
      'You can send up to 10 reports per hour. Try again later.',
      now
    );
    if (limited) return limited;
    const id = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO service_reports (
           id, target_type, target_id, reporter_user_id, reason, details, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(id, parsed.target_type, parsed.target_id, viewer.id, parsed.reason, parsed.details, now)
      .run();
    return json({ ok: true, id }, 201);
  });
}
