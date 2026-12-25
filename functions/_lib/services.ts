import { readSessionUser, validEmail, type SessionAccount } from './accounts';
import { json, mutationOriginAllowed, type AccountEnv, type D1Database } from './http';

export const SERVICE_CATEGORIES = [
  'Electrical',
  'Plumbing',
  'Building & Renovations',
  'Transport & Logistics',
  'IT & Design',
  'Accounting & Tax',
  'Events & Catering',
  'Repairs & Maintenance',
  'Cleaning & Landscaping',
  'General Labour',
  'Other',
] as const;

export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

export const LISTING_STATUSES = ['active', 'paused', 'removed'] as const;
export const REQUEST_STATUSES = ['open', 'closed', 'removed'] as const;
export const OFFER_STATUSES = ['pending', 'accepted', 'declined', 'withdrawn'] as const;
export const REPORT_TARGET_TYPES = ['listing', 'request', 'offer'] as const;
export const REPORT_REASONS = ['spam', 'scam', 'inappropriate', 'other'] as const;

export const RATE_WINDOW_MS = 60 * 60 * 1000;
export const MAX_LISTINGS_PER_HOUR = 5;
export const MAX_REQUESTS_PER_HOUR = 5;
export const MAX_OFFERS_PER_HOUR = 10;
export const MAX_REPORTS_PER_HOUR = 10;

export const LIMITS = {
  title: 120,
  location: 80,
  description: 2000,
  note: 160,
  email: 120,
  phone: 40,
  message: 1000,
  details: 500,
  query: 80,
  currency: 8,
} as const;

const PUBLIC_PAGE_SIZE = 100;

export interface ServicesContext {
  request: Request;
  env: AccountEnv;
  params?: Record<string, string>;
}

export function missingServicesTable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /no such table/i.test(message);
}

export function servicesUnavailable(): Response {
  return json({ error: 'The Services board is not available on this host yet.' }, 503);
}

export function servicesNeedMigration(): Response {
  return json({ error: 'The Services board needs a database update on this host.' }, 503);
}

export function trimText(value: unknown, max: number): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function trimMultiline(value: unknown, max: number): string {
  return String(value ?? '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, max);
}

export function normalizeCurrency(value: unknown): string {
  const code = String(value ?? 'USD')
    .trim()
    .toUpperCase()
    .slice(0, LIMITS.currency);
  return /^[A-Z]{3}$/.test(code) ? code : '';
}

export function isServiceCategory(value: string): value is ServiceCategory {
  return (SERVICE_CATEGORIES as readonly string[]).includes(value);
}

export function likeNeedle(value: string): string {
  return `%${value.replace(/[%_]/g, '')}%`;
}

export function hasContact(email: string, phone: string): boolean {
  return Boolean(email.trim() || phone.trim());
}

export function publicListing(row: {
  id: string;
  title: string;
  category: string;
  location: string;
  description: string;
  rate_note: string;
  currency: string;
  owner_name: string;
  has_contact: number | boolean;
  user_id: string;
  created_at: number;
}, viewerId: string | null) {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    location: row.location,
    description: row.description,
    rate_note: row.rate_note,
    currency: row.currency,
    owner_name: row.owner_name,
    has_contact: Boolean(row.has_contact),
    is_mine: Boolean(viewerId && row.user_id === viewerId),
    created_at: row.created_at,
  };
}

export function publicRequest(row: {
  id: string;
  title: string;
  category: string;
  location: string;
  description: string;
  budget_note: string;
  currency: string;
  owner_name: string;
  has_contact: number | boolean;
  offer_count: number;
  user_id: string;
  created_at: number;
}, viewerId: string | null) {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    location: row.location,
    description: row.description,
    budget_note: row.budget_note,
    currency: row.currency,
    owner_name: row.owner_name,
    offer_count: Number(row.offer_count) || 0,
    has_contact: Boolean(row.has_contact),
    is_mine: Boolean(viewerId && row.user_id === viewerId),
    created_at: row.created_at,
  };
}

export async function withServicesDb(
  env: AccountEnv,
  work: (db: D1Database) => Promise<Response>
): Promise<Response> {
  if (!env.DB) return servicesUnavailable();
  try {
    return await work(env.DB);
  } catch (error) {
    if (missingServicesTable(error)) return servicesNeedMigration();
    throw error;
  }
}

export async function optionalViewer(
  request: Request,
  env: AccountEnv
): Promise<SessionAccount | null> {
  try {
    return await readSessionUser(request, env);
  } catch (error) {
    if (missingServicesTable(error)) return null;
    throw error;
  }
}

export async function requireViewer(
  request: Request,
  env: AccountEnv
): Promise<SessionAccount | Response> {
  if (!env.DB || !env.AUTH_CODE_PEPPER) return servicesUnavailable();
  const user = await readSessionUser(request, env);
  if (!user) return json({ error: 'Sign in required.' }, 401);
  return user;
}

export function requireMutationOrigin(request: Request): Response | null {
  if (mutationOriginAllowed(request)) return null;
  return json({ error: 'This request was blocked.' }, 403);
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown> | Response> {
  try {
    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return json({ error: 'Send a JSON object.' }, 400);
    }
    return body as Record<string, unknown>;
  } catch {
    return json({ error: 'The request body was not JSON.' }, 400);
  }
}

export function parseBrowseFilters(url: URL): { q: string; category: string; location: string } | Response {
  const q = trimText(url.searchParams.get('q') || '', LIMITS.query);
  const category = trimText(url.searchParams.get('category') || '', 80);
  const location = trimText(url.searchParams.get('location') || '', LIMITS.location);
  if (category && !isServiceCategory(category)) {
    return json({ error: 'Choose a listed service category.' }, 400);
  }
  return { q, category, location };
}

interface ContactFields {
  title: string;
  category: string;
  location: string;
  description: string;
  currency: string;
  contact_email: string;
  contact_phone: string;
}

export function parseContactPost(body: Record<string, unknown>): ContactFields | Response {
  const title = trimText(body.title, LIMITS.title);
  const category = trimText(body.category, 80);
  const location = trimText(body.location, LIMITS.location);
  const description = trimMultiline(body.description, LIMITS.description);
  const currency = normalizeCurrency(body.currency || 'USD');
  const contact_email = trimText(body.contact_email, LIMITS.email).toLowerCase();
  const contact_phone = trimText(body.contact_phone, LIMITS.phone);

  if (title.length < 4) return json({ error: 'Enter a title of at least 4 characters.' }, 400);
  if (!isServiceCategory(category)) return json({ error: 'Choose a listed service category.' }, 400);
  if (location.length < 2) return json({ error: 'Enter a town or area.' }, 400);
  if (description.length < 12) return json({ error: 'Describe the work in at least 12 characters.' }, 400);
  if (!currency) return json({ error: 'Choose a 3-letter currency code such as USD or ZWG.' }, 400);
  if (contact_email && !validEmail(contact_email)) {
    return json({ error: 'Enter a valid contact email, or leave it blank.' }, 400);
  }
  if (contact_phone && !/^[0-9+()\-\s]{6,40}$/.test(contact_phone)) {
    return json({ error: 'Enter a valid contact phone, or leave it blank.' }, 400);
  }
  return { title, category, location, description, currency, contact_email, contact_phone };
}

export function parseListingWrite(body: Record<string, unknown>) {
  const base = parseContactPost(body);
  if (base instanceof Response) return base;
  const rate_note = trimText(body.rate_note, LIMITS.note);
  const statusRaw = trimText(body.status || 'active', 20);
  if (statusRaw && statusRaw !== 'active' && statusRaw !== 'paused') {
    return json({ error: 'A listing can be active or paused.' }, 400);
  }
  return { ...base, rate_note, status: (statusRaw || 'active') as 'active' | 'paused' };
}

export function parseRequestWrite(body: Record<string, unknown>) {
  const base = parseContactPost(body);
  if (base instanceof Response) return base;
  const budget_note = trimText(body.budget_note, LIMITS.note);
  const statusRaw = trimText(body.status || 'open', 20);
  if (statusRaw && statusRaw !== 'open' && statusRaw !== 'closed') {
    return json({ error: 'A request can be open or closed.' }, 400);
  }
  return { ...base, budget_note, status: (statusRaw || 'open') as 'open' | 'closed' };
}

export function parseOfferWrite(body: Record<string, unknown>) {
  const message = trimMultiline(body.message, LIMITS.message);
  const currency = normalizeCurrency(body.currency || 'USD');
  if (message.length < 8) return json({ error: 'Write a short message of at least 8 characters.' }, 400);
  if (!currency) return json({ error: 'Choose a 3-letter currency code such as USD or ZWG.' }, 400);
  let proposed_amount: number | null = null;
  if (body.proposed_amount !== undefined && body.proposed_amount !== null && body.proposed_amount !== '') {
    const amount = Number(body.proposed_amount);
    if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000_000) {
      return json({ error: 'Enter a valid proposed amount, or leave it blank.' }, 400);
    }
    proposed_amount = Math.round(amount * 100) / 100;
  }
  return { message, currency, proposed_amount };
}

export function parseReportWrite(body: Record<string, unknown>) {
  const target_type = trimText(body.target_type, 20);
  const target_id = trimText(body.target_id, 80);
  const reason = trimText(body.reason, 40);
  const details = trimMultiline(body.details, LIMITS.details);
  if (!(REPORT_TARGET_TYPES as readonly string[]).includes(target_type)) {
    return json({ error: 'Report a listing, request, or offer.' }, 400);
  }
  if (!target_id) return json({ error: 'Choose what you are reporting.' }, 400);
  if (!(REPORT_REASONS as readonly string[]).includes(reason)) {
    return json({ error: 'Choose a report reason.' }, 400);
  }
  return {
    target_type: target_type as (typeof REPORT_TARGET_TYPES)[number],
    target_id,
    reason: reason as (typeof REPORT_REASONS)[number],
    details,
  };
}

export async function countRecent(
  db: D1Database,
  sql: string,
  userId: string,
  since: number
): Promise<number> {
  const rows = await db.prepare(sql).bind(userId, since).all<{ id: string }>();
  return (rows.results || []).length;
}

export async function enforceRateLimit(
  db: D1Database,
  sql: string,
  userId: string,
  limit: number,
  message: string,
  now: number
): Promise<Response | null> {
  const count = await countRecent(db, sql, userId, now - RATE_WINDOW_MS);
  if (count >= limit) return json({ error: message }, 429);
  return null;
}

export const LISTING_RATE_SQL =
  'SELECT id FROM service_listings WHERE user_id = ? AND created_at > ?';
export const REQUEST_RATE_SQL =
  'SELECT id FROM service_requests WHERE user_id = ? AND created_at > ?';
export const OFFER_RATE_SQL = 'SELECT id FROM service_offers WHERE user_id = ? AND created_at > ?';
export const REPORT_RATE_SQL =
  'SELECT id FROM service_reports WHERE reporter_user_id = ? AND created_at > ?';

export async function listPublicListings(
  db: D1Database,
  filters: { q: string; category: string; location: string },
  viewerId: string | null
) {
  const qLike = filters.q ? likeNeedle(filters.q.toLowerCase()) : '';
  const locationLike = filters.location ? likeNeedle(filters.location.toLowerCase()) : '';
  const rows = await db
    .prepare(
      `SELECT l.id, l.title, l.category, l.location, l.description, l.rate_note, l.currency,
              l.user_id, l.created_at, u.display_name AS owner_name,
              CASE WHEN length(l.contact_email) > 0 OR length(l.contact_phone) > 0 THEN 1 ELSE 0 END AS has_contact
       FROM service_listings l
       JOIN users u ON u.id = l.user_id
       WHERE l.status = 'active'
         AND (? = '' OR l.category = ?)
         AND (? = '' OR lower(l.location) LIKE ?)
         AND (? = '' OR lower(l.title) LIKE ? OR lower(l.description) LIKE ? OR lower(l.location) LIKE ?)
       ORDER BY l.created_at DESC
       LIMIT ?`
    )
    .bind(
      filters.category,
      filters.category,
      filters.location,
      locationLike,
      filters.q,
      qLike,
      qLike,
      qLike,
      PUBLIC_PAGE_SIZE
    )
    .all<Parameters<typeof publicListing>[0]>();
  return (rows.results || []).map((row) => publicListing(row, viewerId));
}

export async function listPublicRequests(
  db: D1Database,
  filters: { q: string; category: string; location: string },
  viewerId: string | null
) {
  const qLike = filters.q ? likeNeedle(filters.q.toLowerCase()) : '';
  const locationLike = filters.location ? likeNeedle(filters.location.toLowerCase()) : '';
  const rows = await db
    .prepare(
      `SELECT r.id, r.title, r.category, r.location, r.description, r.budget_note, r.currency,
              r.user_id, r.created_at, u.display_name AS owner_name,
              CASE WHEN length(r.contact_email) > 0 OR length(r.contact_phone) > 0 THEN 1 ELSE 0 END AS has_contact,
              (SELECT COUNT(*) FROM service_offers o WHERE o.request_id = r.id AND o.status != 'withdrawn') AS offer_count
       FROM service_requests r
       JOIN users u ON u.id = r.user_id
       WHERE r.status = 'open'
         AND (? = '' OR r.category = ?)
         AND (? = '' OR lower(r.location) LIKE ?)
         AND (? = '' OR lower(r.title) LIKE ? OR lower(r.description) LIKE ? OR lower(r.location) LIKE ?)
       ORDER BY r.created_at DESC
       LIMIT ?`
    )
    .bind(
      filters.category,
      filters.category,
      filters.location,
      locationLike,
      filters.q,
      qLike,
      qLike,
      qLike,
      PUBLIC_PAGE_SIZE
    )
    .all<Parameters<typeof publicRequest>[0]>();
  return (rows.results || []).map((row) => publicRequest(row, viewerId));
}

export { json };
