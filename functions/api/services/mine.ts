import { json, requireViewer, withServicesDb, type ServicesContext } from '../../_lib/services';

export async function onRequestGet(context: ServicesContext): Promise<Response> {
  const viewer = await requireViewer(context.request, context.env);
  if (viewer instanceof Response) return viewer;

  return withServicesDb(context.env, async (db) => {
    const listings = await db
      .prepare(
        `SELECT id, title, category, location, description, rate_note, currency,
                contact_email, contact_phone, status, created_at, updated_at
         FROM service_listings
         WHERE user_id = ? AND status != 'removed'
         ORDER BY created_at DESC`
      )
      .bind(viewer.id)
      .all<Record<string, unknown>>();

    const requests = await db
      .prepare(
        `SELECT id, title, category, location, description, budget_note, currency,
                contact_email, contact_phone, status, created_at, updated_at
         FROM service_requests
         WHERE user_id = ? AND status != 'removed'
         ORDER BY created_at DESC`
      )
      .bind(viewer.id)
      .all<{
        id: string;
        title: string;
        category: string;
        location: string;
        description: string;
        budget_note: string;
        currency: string;
        contact_email: string;
        contact_phone: string;
        status: string;
        created_at: number;
        updated_at: number;
      }>();

    const requestRows = requests.results || [];
    const requestsWithOffers = [];
    for (const request of requestRows) {
      const offers = await db
        .prepare(
          `SELECT o.id, o.message, o.proposed_amount, o.currency, o.status, o.created_at, o.updated_at,
                  u.display_name AS bidder_name
           FROM service_offers o
           JOIN users u ON u.id = o.user_id
           WHERE o.request_id = ?
           ORDER BY o.created_at DESC`
        )
        .bind(request.id)
        .all<Record<string, unknown>>();
      requestsWithOffers.push({ ...request, offers: offers.results || [] });
    }

    const sent = await db
      .prepare(
        `SELECT o.id, o.request_id, o.message, o.proposed_amount, o.currency, o.status,
                o.created_at, o.updated_at,
                r.title AS request_title, r.category AS request_category, r.location AS request_location,
                r.status AS request_status, r.currency AS request_currency,
                u.display_name AS request_owner_name
         FROM service_offers o
         JOIN service_requests r ON r.id = o.request_id
         JOIN users u ON u.id = r.user_id
         WHERE o.user_id = ?
         ORDER BY o.created_at DESC`
      )
      .bind(viewer.id)
      .all<Record<string, unknown>>();

    return json({
      listings: listings.results || [],
      requests: requestsWithOffers,
      offers: sent.results || [],
    });
  });
}
