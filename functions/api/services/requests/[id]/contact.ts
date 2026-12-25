import { json, requireViewer, withServicesDb, type ServicesContext } from '../../../../_lib/services';

export async function onRequestGet(context: ServicesContext): Promise<Response> {
  const viewer = await requireViewer(context.request, context.env);
  if (viewer instanceof Response) return viewer;
  const id = String(context.params?.id || '');
  if (!id) return json({ error: 'That request could not be found.' }, 404);

  return withServicesDb(context.env, async (db) => {
    const row = await db
      .prepare(
        `SELECT contact_email, contact_phone, status
         FROM service_requests WHERE id = ?`
      )
      .bind(id)
      .first<{ contact_email: string; contact_phone: string; status: string }>();
    if (!row || row.status === 'removed') return json({ error: 'That request could not be found.' }, 404);
    return json({
      contact_email: row.contact_email || '',
      contact_phone: row.contact_phone || '',
    });
  });
}
