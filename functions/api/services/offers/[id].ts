import {
  json,
  readJsonBody,
  requireMutationOrigin,
  requireViewer,
  trimText,
  withServicesDb,
  type ServicesContext,
} from '../../../_lib/services';

export async function onRequestPatch(context: ServicesContext): Promise<Response> {
  const blocked = requireMutationOrigin(context.request);
  if (blocked) return blocked;
  const viewer = await requireViewer(context.request, context.env);
  if (viewer instanceof Response) return viewer;
  const id = String(context.params?.id || '');
  if (!id) return json({ error: 'That offer could not be found.' }, 404);
  const body = await readJsonBody(context.request);
  if (body instanceof Response) return body;
  const nextStatus = trimText(body.status, 20);
  if (nextStatus !== 'accepted' && nextStatus !== 'declined' && nextStatus !== 'withdrawn') {
    return json({ error: 'Accept, decline, or withdraw a pending offer.' }, 400);
  }

  return withServicesDb(context.env, async (db) => {
    const offer = await db
      .prepare(
        `SELECT o.id, o.user_id, o.status, o.request_id, r.user_id AS owner_id, r.status AS request_status
         FROM service_offers o
         JOIN service_requests r ON r.id = o.request_id
         WHERE o.id = ?`
      )
      .bind(id)
      .first<{
        id: string;
        user_id: string;
        status: string;
        request_id: string;
        owner_id: string;
        request_status: string;
      }>();
    if (!offer || offer.request_status === 'removed') {
      return json({ error: 'That offer could not be found.' }, 404);
    }
    if (offer.status !== 'pending') {
      return json({ error: 'Only a pending offer can be updated.' }, 409);
    }
    if (nextStatus === 'withdrawn') {
      if (offer.user_id !== viewer.id) {
        return json({ error: 'You can only withdraw your own offer.' }, 403);
      }
    } else if (offer.owner_id !== viewer.id) {
      return json({ error: 'Only the person who posted this request can accept or decline offers.' }, 403);
    }

    await db
      .prepare('UPDATE service_offers SET status = ?, updated_at = ? WHERE id = ?')
      .bind(nextStatus, Date.now(), id)
      .run();
    return json({ ok: true, id, status: nextStatus });
  });
}
