import {
  enforceRateLimit,
  json,
  MAX_OFFERS_PER_HOUR,
  OFFER_RATE_SQL,
  parseOfferWrite,
  readJsonBody,
  requireMutationOrigin,
  requireViewer,
  withServicesDb,
  type ServicesContext,
} from '../../../../_lib/services';

export async function onRequestPost(context: ServicesContext): Promise<Response> {
  const blocked = requireMutationOrigin(context.request);
  if (blocked) return blocked;
  const viewer = await requireViewer(context.request, context.env);
  if (viewer instanceof Response) return viewer;
  const requestId = String(context.params?.id || '');
  if (!requestId) return json({ error: 'That request could not be found.' }, 404);
  const body = await readJsonBody(context.request);
  if (body instanceof Response) return body;
  const parsed = parseOfferWrite(body);
  if (parsed instanceof Response) return parsed;

  return withServicesDb(context.env, async (db) => {
    const request = await db
      .prepare('SELECT id, user_id, status FROM service_requests WHERE id = ?')
      .bind(requestId)
      .first<{ id: string; user_id: string; status: string }>();
    if (!request || request.status === 'removed') {
      return json({ error: 'That request could not be found.' }, 404);
    }
    if (request.status !== 'open') {
      return json({ error: 'This request is closed and is not taking offers.' }, 409);
    }
    if (request.user_id === viewer.id) {
      return json({ error: 'You cannot offer on your own request.' }, 400);
    }
    const existing = await db
      .prepare(
        `SELECT id FROM service_offers
         WHERE request_id = ? AND user_id = ? AND status = 'pending'`
      )
      .bind(requestId, viewer.id)
      .first<{ id: string }>();
    if (existing) {
      return json({ error: 'You already have a pending offer on this request.' }, 409);
    }

    const now = Date.now();
    const limited = await enforceRateLimit(
      db,
      OFFER_RATE_SQL,
      viewer.id,
      MAX_OFFERS_PER_HOUR,
      'You can send up to 10 offers per hour. Try again later.',
      now
    );
    if (limited) return limited;

    const id = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO service_offers (
           id, request_id, user_id, message, proposed_amount, currency, status, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
      )
      .bind(id, requestId, viewer.id, parsed.message, parsed.proposed_amount, parsed.currency, now, now)
      .run();
    return json({ id, status: 'pending' }, 201);
  });
}
