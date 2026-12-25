import {
  enforceRateLimit,
  json,
  listPublicRequests,
  MAX_REQUESTS_PER_HOUR,
  optionalViewer,
  parseBrowseFilters,
  parseRequestWrite,
  readJsonBody,
  REQUEST_RATE_SQL,
  requireMutationOrigin,
  requireViewer,
  withServicesDb,
  type ServicesContext,
} from '../../_lib/services';

export async function onRequestGet(context: ServicesContext): Promise<Response> {
  const filters = parseBrowseFilters(new URL(context.request.url));
  if (filters instanceof Response) return filters;
  return withServicesDb(context.env, async (db) => {
    const viewer = await optionalViewer(context.request, context.env);
    const requests = await listPublicRequests(db, filters, viewer?.id ?? null);
    return json({ requests });
  });
}

export async function onRequestPost(context: ServicesContext): Promise<Response> {
  const blocked = requireMutationOrigin(context.request);
  if (blocked) return blocked;
  const viewer = await requireViewer(context.request, context.env);
  if (viewer instanceof Response) return viewer;
  const body = await readJsonBody(context.request);
  if (body instanceof Response) return body;
  const parsed = parseRequestWrite(body);
  if (parsed instanceof Response) return parsed;

  return withServicesDb(context.env, async (db) => {
    const now = Date.now();
    const limited = await enforceRateLimit(
      db,
      REQUEST_RATE_SQL,
      viewer.id,
      MAX_REQUESTS_PER_HOUR,
      'You can post up to 5 requests per hour. Try again later.',
      now
    );
    if (limited) return limited;
    const id = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO service_requests (
           id, user_id, title, category, location, description, budget_note, currency,
           contact_email, contact_phone, status, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        viewer.id,
        parsed.title,
        parsed.category,
        parsed.location,
        parsed.description,
        parsed.budget_note,
        parsed.currency,
        parsed.contact_email,
        parsed.contact_phone,
        parsed.status,
        now,
        now
      )
      .run();
    return json({ id, status: parsed.status }, 201);
  });
}
