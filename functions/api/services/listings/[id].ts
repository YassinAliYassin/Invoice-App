import type { D1Database } from '../../../_lib/http';
import {
  json,
  parseListingWrite,
  readJsonBody,
  requireMutationOrigin,
  requireViewer,
  withServicesDb,
  type ServicesContext,
} from '../../../_lib/services';

interface ListingRow {
  id: string;
  user_id: string;
  status: string;
}

async function loadOwnedListing(
  db: D1Database,
  id: string,
  userId: string
): Promise<ListingRow | Response> {
  const row = await db
    .prepare('SELECT id, user_id, status FROM service_listings WHERE id = ?')
    .bind(id)
    .first<ListingRow>();
  if (!row || row.status === 'removed') return json({ error: 'That listing could not be found.' }, 404);
  if (row.user_id !== userId) return json({ error: 'You can only change your own listing.' }, 403);
  return row;
}

export async function onRequestPatch(context: ServicesContext): Promise<Response> {
  const blocked = requireMutationOrigin(context.request);
  if (blocked) return blocked;
  const viewer = await requireViewer(context.request, context.env);
  if (viewer instanceof Response) return viewer;
  const id = String(context.params?.id || '');
  if (!id) return json({ error: 'That listing could not be found.' }, 404);
  const body = await readJsonBody(context.request);
  if (body instanceof Response) return body;
  const parsed = parseListingWrite(body);
  if (parsed instanceof Response) return parsed;

  return withServicesDb(context.env, async (db) => {
    const owned = await loadOwnedListing(db, id, viewer.id);
    if (owned instanceof Response) return owned;
    const now = Date.now();
    await db
      .prepare(
        `UPDATE service_listings
         SET title = ?, category = ?, location = ?, description = ?, rate_note = ?, currency = ?,
             contact_email = ?, contact_phone = ?, status = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .bind(
        parsed.title,
        parsed.category,
        parsed.location,
        parsed.description,
        parsed.rate_note,
        parsed.currency,
        parsed.contact_email,
        parsed.contact_phone,
        parsed.status,
        now,
        id,
        viewer.id
      )
      .run();
    return json({ ok: true, id, status: parsed.status });
  });
}

export async function onRequestDelete(context: ServicesContext): Promise<Response> {
  const blocked = requireMutationOrigin(context.request);
  if (blocked) return blocked;
  const viewer = await requireViewer(context.request, context.env);
  if (viewer instanceof Response) return viewer;
  const id = String(context.params?.id || '');
  if (!id) return json({ error: 'That listing could not be found.' }, 404);

  return withServicesDb(context.env, async (db) => {
    const owned = await loadOwnedListing(db, id, viewer.id);
    if (owned instanceof Response) return owned;
    await db
      .prepare(`UPDATE service_listings SET status = 'removed', updated_at = ? WHERE id = ? AND user_id = ?`)
      .bind(Date.now(), id, viewer.id)
      .run();
    return json({ ok: true, id, status: 'removed' });
  });
}
