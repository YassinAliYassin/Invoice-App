import { describe, expect, it } from 'vitest';
import { hashSecret } from '../../../src/utils/otp';
import type { AccountEnv, D1Database, D1Prepared } from '../../_lib/http';
import { onRequestGet as listingsGet, onRequestPost as listingsPost } from './listings';
import { onRequestDelete as listingDelete, onRequestPatch as listingPatch } from './listings/[id]';
import { onRequestGet as listingContact } from './listings/[id]/contact';
import { onRequestGet as requestsGet, onRequestPost as requestsPost } from './requests';
import { onRequestDelete as requestDelete, onRequestPatch as requestPatch } from './requests/[id]';
import { onRequestGet as requestContactGet } from './requests/[id]/contact';
import { onRequestPost as offerPost } from './requests/[id]/offers';
import { onRequestPatch as offerPatch } from './offers/[id]';
import { onRequestGet as mineGet } from './mine';
import { onRequestPost as reportsPost } from './reports';

interface UserRow {
  id: string;
  email: string;
  display_name: string;
}

interface SessionRow {
  user_id: string;
  token_hash: string;
  expires_at: number;
}

interface ListingRow {
  id: string;
  user_id: string;
  title: string;
  category: string;
  location: string;
  description: string;
  rate_note: string;
  currency: string;
  contact_email: string;
  contact_phone: string;
  status: string;
  created_at: number;
  updated_at: number;
}

interface RequestRow {
  id: string;
  user_id: string;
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
}

interface OfferRow {
  id: string;
  request_id: string;
  user_id: string;
  message: string;
  proposed_amount: number | null;
  currency: string;
  status: string;
  created_at: number;
  updated_at: number;
}

interface ReportRow {
  id: string;
  target_type: string;
  target_id: string;
  reporter_user_id: string;
  reason: string;
  details: string;
  created_at: number;
}

function likeMatch(value: string, pattern: string): boolean {
  if (!pattern) return true;
  const needle = pattern.replace(/%/g, '').toLowerCase();
  return value.toLowerCase().includes(needle);
}

class MemoryServicesD1 implements D1Database {
  migrated = true;
  users: UserRow[] = [];
  sessions: SessionRow[] = [];
  listings: ListingRow[] = [];
  requests: RequestRow[] = [];
  offers: OfferRow[] = [];
  reports: ReportRow[] = [];

  prepare(sql: string): D1Prepared {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    const bind = (...values: unknown[]): D1Prepared => {
      const first = async <T>(): Promise<T | null> => {
        this.assertMigrated(normalized);
        if (normalized.includes('FROM sessions JOIN users')) {
          const session = this.sessions.find((row) => row.token_hash === values[0]);
          if (!session) return null;
          const user = this.users.find((row) => row.id === session.user_id);
          if (!user) return null;
          return { ...user, expires_at: session.expires_at } as T;
        }
        if (normalized.startsWith('SELECT id, user_id, status FROM service_listings WHERE id = ?')) {
          return (this.listings.find((row) => row.id === values[0]) || null) as T | null;
        }
        if (normalized.startsWith('SELECT id, user_id, status FROM service_requests WHERE id = ?')) {
          return (this.requests.find((row) => row.id === values[0]) || null) as T | null;
        }
        if (normalized.startsWith('SELECT contact_email, contact_phone, status FROM service_listings WHERE id = ?')) {
          const row = this.listings.find((item) => item.id === values[0]);
          return (row
            ? { contact_email: row.contact_email, contact_phone: row.contact_phone, status: row.status }
            : null) as T | null;
        }
        if (normalized.startsWith('SELECT contact_email, contact_phone, status FROM service_requests WHERE id = ?')) {
          const row = this.requests.find((item) => item.id === values[0]);
          return (row
            ? { contact_email: row.contact_email, contact_phone: row.contact_phone, status: row.status }
            : null) as T | null;
        }
        if (normalized.includes("FROM service_offers WHERE request_id = ? AND user_id = ? AND status = 'pending'")) {
          return (this.offers.find(
            (row) => row.request_id === values[0] && row.user_id === values[1] && row.status === 'pending'
          ) || null) as T | null;
        }
        if (normalized.includes('FROM service_offers o JOIN service_requests r ON r.id = o.request_id WHERE o.id = ?')) {
          const offer = this.offers.find((row) => row.id === values[0]);
          if (!offer) return null;
          const request = this.requests.find((row) => row.id === offer.request_id);
          if (!request) return null;
          if (normalized.includes("r.status != 'removed'")) {
            return (request.status !== 'removed' ? { id: offer.id } : null) as T | null;
          }
          return {
            id: offer.id,
            user_id: offer.user_id,
            status: offer.status,
            request_id: offer.request_id,
            owner_id: request.user_id,
            request_status: request.status,
          } as T;
        }
        if (normalized.startsWith("SELECT id FROM service_listings WHERE id = ? AND status != 'removed'")) {
          const row = this.listings.find((item) => item.id === values[0] && item.status !== 'removed');
          return (row ? { id: row.id } : null) as T | null;
        }
        if (normalized.startsWith("SELECT id FROM service_requests WHERE id = ? AND status != 'removed'")) {
          const row = this.requests.find((item) => item.id === values[0] && item.status !== 'removed');
          return (row ? { id: row.id } : null) as T | null;
        }
        throw new Error(`Unhandled first SQL: ${normalized}`);
      };

      const all = async <T>() => {
        this.assertMigrated(normalized);
        if (normalized.startsWith('SELECT id FROM service_listings WHERE user_id = ? AND created_at > ?')) {
          return {
            results: this.listings
              .filter((row) => row.user_id === values[0] && row.created_at > Number(values[1]))
              .map((row) => ({ id: row.id })) as T[],
          };
        }
        if (normalized.startsWith('SELECT id FROM service_requests WHERE user_id = ? AND created_at > ?')) {
          return {
            results: this.requests
              .filter((row) => row.user_id === values[0] && row.created_at > Number(values[1]))
              .map((row) => ({ id: row.id })) as T[],
          };
        }
        if (normalized.startsWith('SELECT id FROM service_offers WHERE user_id = ? AND created_at > ?')) {
          return {
            results: this.offers
              .filter((row) => row.user_id === values[0] && row.created_at > Number(values[1]))
              .map((row) => ({ id: row.id })) as T[],
          };
        }
        if (normalized.startsWith('SELECT id FROM service_reports WHERE reporter_user_id = ? AND created_at > ?')) {
          return {
            results: this.reports
              .filter((row) => row.reporter_user_id === values[0] && row.created_at > Number(values[1]))
              .map((row) => ({ id: row.id })) as T[],
          };
        }
        if (normalized.includes('FROM service_listings l JOIN users u')) {
          const [category, , location, locationLike, q, qLike] = values as string[];
          const rows = this.listings
            .filter((row) => row.status === 'active')
            .filter((row) => !category || row.category === category)
            .filter((row) => !location || likeMatch(row.location, locationLike))
            .filter(
              (row) =>
                !q ||
                likeMatch(row.title, qLike) ||
                likeMatch(row.description, qLike) ||
                likeMatch(row.location, qLike)
            )
            .sort((a, b) => b.created_at - a.created_at)
            .map((row) => {
              const owner = this.users.find((user) => user.id === row.user_id);
              return {
                id: row.id,
                title: row.title,
                category: row.category,
                location: row.location,
                description: row.description,
                rate_note: row.rate_note,
                currency: row.currency,
                user_id: row.user_id,
                created_at: row.created_at,
                owner_name: owner?.display_name || '',
                has_contact: row.contact_email || row.contact_phone ? 1 : 0,
              };
            });
          return { results: rows as T[] };
        }
        if (normalized.includes('FROM service_requests r JOIN users u')) {
          const [category, , location, locationLike, q, qLike] = values as string[];
          const rows = this.requests
            .filter((row) => row.status === 'open')
            .filter((row) => !category || row.category === category)
            .filter((row) => !location || likeMatch(row.location, locationLike))
            .filter(
              (row) =>
                !q ||
                likeMatch(row.title, qLike) ||
                likeMatch(row.description, qLike) ||
                likeMatch(row.location, qLike)
            )
            .sort((a, b) => b.created_at - a.created_at)
            .map((row) => {
              const owner = this.users.find((user) => user.id === row.user_id);
              return {
                id: row.id,
                title: row.title,
                category: row.category,
                location: row.location,
                description: row.description,
                budget_note: row.budget_note,
                currency: row.currency,
                user_id: row.user_id,
                created_at: row.created_at,
                owner_name: owner?.display_name || '',
                has_contact: row.contact_email || row.contact_phone ? 1 : 0,
                offer_count: this.offers.filter((offer) => offer.request_id === row.id && offer.status !== 'withdrawn')
                  .length,
              };
            });
          return { results: rows as T[] };
        }
        if (normalized.includes('FROM service_listings WHERE user_id = ? AND status != \'removed\'')) {
          return {
            results: this.listings
              .filter((row) => row.user_id === values[0] && row.status !== 'removed')
              .sort((a, b) => b.created_at - a.created_at) as T[],
          };
        }
        if (normalized.includes('FROM service_requests WHERE user_id = ? AND status != \'removed\'')) {
          return {
            results: this.requests
              .filter((row) => row.user_id === values[0] && row.status !== 'removed')
              .sort((a, b) => b.created_at - a.created_at) as T[],
          };
        }
        if (normalized.includes('FROM service_offers o JOIN users u ON u.id = o.user_id WHERE o.request_id = ?')) {
          return {
            results: this.offers
              .filter((row) => row.request_id === values[0])
              .sort((a, b) => b.created_at - a.created_at)
              .map((row) => ({
                ...row,
                bidder_name: this.users.find((user) => user.id === row.user_id)?.display_name || '',
              })) as T[],
          };
        }
        if (normalized.includes('FROM service_offers o JOIN service_requests r ON r.id = o.request_id JOIN users u')) {
          return {
            results: this.offers
              .filter((row) => row.user_id === values[0])
              .map((row) => {
                const request = this.requests.find((item) => item.id === row.request_id);
                const owner = this.users.find((user) => user.id === request?.user_id);
                return {
                  ...row,
                  request_title: request?.title || '',
                  request_category: request?.category || '',
                  request_location: request?.location || '',
                  request_status: request?.status || '',
                  request_currency: request?.currency || '',
                  request_owner_name: owner?.display_name || '',
                };
              }) as T[],
          };
        }
        throw new Error(`Unhandled all SQL: ${normalized}`);
      };

      const run = async () => {
        this.assertMigrated(normalized);
        if (normalized.startsWith('INSERT INTO service_listings')) {
          const [
            id,
            user_id,
            title,
            category,
            location,
            description,
            rate_note,
            currency,
            contact_email,
            contact_phone,
            status,
            created_at,
            updated_at,
          ] = values as [string, string, string, string, string, string, string, string, string, string, string, number, number];
          this.listings.push({
            id,
            user_id,
            title,
            category,
            location,
            description,
            rate_note,
            currency,
            contact_email,
            contact_phone,
            status,
            created_at,
            updated_at,
          });
          return { success: true };
        }
        if (normalized.startsWith('INSERT INTO service_requests')) {
          const [
            id,
            user_id,
            title,
            category,
            location,
            description,
            budget_note,
            currency,
            contact_email,
            contact_phone,
            status,
            created_at,
            updated_at,
          ] = values as [string, string, string, string, string, string, string, string, string, string, string, number, number];
          this.requests.push({
            id,
            user_id,
            title,
            category,
            location,
            description,
            budget_note,
            currency,
            contact_email,
            contact_phone,
            status,
            created_at,
            updated_at,
          });
          return { success: true };
        }
        if (normalized.startsWith('INSERT INTO service_offers')) {
          const [id, request_id, user_id, message, proposed_amount, currency, created_at, updated_at] = values as [
            string,
            string,
            string,
            string,
            number | null,
            string,
            number,
            number,
          ];
          this.offers.push({
            id,
            request_id,
            user_id,
            message,
            proposed_amount,
            currency,
            status: 'pending',
            created_at,
            updated_at,
          });
          return { success: true };
        }
        if (normalized.startsWith('INSERT INTO service_reports')) {
          const [id, target_type, target_id, reporter_user_id, reason, details, created_at] = values as [
            string,
            string,
            string,
            string,
            string,
            string,
            number,
          ];
          this.reports.push({ id, target_type, target_id, reporter_user_id, reason, details, created_at });
          return { success: true };
        }
        if (normalized.startsWith('UPDATE service_listings SET title = ?')) {
          const row = this.listings.find((item) => item.id === values[10] && item.user_id === values[11]);
          if (row) {
            row.title = String(values[0]);
            row.category = String(values[1]);
            row.location = String(values[2]);
            row.description = String(values[3]);
            row.rate_note = String(values[4]);
            row.currency = String(values[5]);
            row.contact_email = String(values[6]);
            row.contact_phone = String(values[7]);
            row.status = String(values[8]);
            row.updated_at = Number(values[9]);
          }
          return { success: true };
        }
        if (normalized.startsWith("UPDATE service_listings SET status = 'removed'")) {
          const row = this.listings.find((item) => item.id === values[1] && item.user_id === values[2]);
          if (row) {
            row.status = 'removed';
            row.updated_at = Number(values[0]);
          }
          return { success: true };
        }
        if (normalized.startsWith('UPDATE service_requests SET title = ?')) {
          const row = this.requests.find((item) => item.id === values[10] && item.user_id === values[11]);
          if (row) {
            row.title = String(values[0]);
            row.category = String(values[1]);
            row.location = String(values[2]);
            row.description = String(values[3]);
            row.budget_note = String(values[4]);
            row.currency = String(values[5]);
            row.contact_email = String(values[6]);
            row.contact_phone = String(values[7]);
            row.status = String(values[8]);
            row.updated_at = Number(values[9]);
          }
          return { success: true };
        }
        if (normalized.startsWith("UPDATE service_requests SET status = 'removed'")) {
          const row = this.requests.find((item) => item.id === values[1] && item.user_id === values[2]);
          if (row) {
            row.status = 'removed';
            row.updated_at = Number(values[0]);
          }
          return { success: true };
        }
        if (normalized.startsWith('UPDATE service_offers SET status = ?')) {
          const row = this.offers.find((item) => item.id === values[2]);
          if (row) {
            row.status = String(values[0]);
            row.updated_at = Number(values[1]);
          }
          return { success: true };
        }
        throw new Error(`Unhandled run SQL: ${normalized}`);
      };

      return { bind, first, all, run };
    };
    return bind();
  }

  private assertMigrated(sql: string) {
    if (!this.migrated && /service_/.test(sql)) {
      throw new Error('no such table: service_listings');
    }
  }
}

function envFor(db: MemoryServicesD1): AccountEnv {
  return { DB: db, AUTH_CODE_PEPPER: 'pepper' };
}

async function signIn(db: MemoryServicesD1, user: UserRow, token: string): Promise<string> {
  db.users.push(user);
  db.sessions.push({
    user_id: user.id,
    token_hash: await hashSecret('pepper', token),
    expires_at: Date.now() + 60_000,
  });
  return `ziminvoice_session=${token}`;
}

const listingBody = {
  title: 'Harare electrician',
  category: 'Electrical',
  location: 'Harare',
  description: 'Domestic rewires, prepaid meters, and fault finding.',
  rate_note: 'From USD 40',
  currency: 'USD',
  contact_email: 'sparks@example.com',
  contact_phone: '0772000000',
};

const requestBody = {
  title: 'Need a plumber today',
  category: 'Plumbing',
  location: 'Bulawayo',
  description: 'Kitchen tap is leaking and the stopcock is stuck.',
  budget_note: 'Around USD 80',
  currency: 'USD',
  contact_email: 'jobs@example.com',
  contact_phone: '0711000000',
};

describe('services board API', () => {
  it('lets visitors browse without leaking contact details or login emails', async () => {
    const db = new MemoryServicesD1();
    const env = envFor(db);
    const cookie = await signIn(db, { id: 'u1', email: 'owner-login@example.com', display_name: 'Rudo Sparks' }, 'tok-1');
    const created = await listingsPost({
      request: new Request('https://ziminvoice.com/api/services/listings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify(listingBody),
      }),
      env,
    });
    expect(created.status).toBe(201);

    const listed = await listingsGet({
      request: new Request('https://ziminvoice.com/api/services/listings?q=rewire&category=Electrical&location=Harare'),
      env,
    });
    expect(listed.status).toBe(200);
    const body = (await listed.json()) as { listings: Record<string, unknown>[] };
    expect(body.listings).toHaveLength(1);
    expect(body.listings[0].owner_name).toBe('Rudo Sparks');
    expect(body.listings[0].has_contact).toBe(true);
    expect(body.listings[0].is_mine).toBe(false);
    const raw = JSON.stringify(body);
    expect(raw).not.toContain('contact_email');
    expect(raw).not.toContain('contact_phone');
    expect(raw).not.toContain('owner-login@example.com');
    expect(raw).not.toContain('sparks@example.com');
    expect(raw).not.toContain('0772000000');
  });

  it('requires sign-in for mutations, contact details, mine, and reports', async () => {
    const db = new MemoryServicesD1();
    const env = envFor(db);
    const unauth = [
      listingsPost({
        request: new Request('https://ziminvoice.com/api/services/listings', {
          method: 'POST',
          body: JSON.stringify(listingBody),
        }),
        env,
      }),
      listingPatch({
        request: new Request('https://ziminvoice.com/api/services/listings/x', {
          method: 'PATCH',
          body: JSON.stringify(listingBody),
        }),
        env,
        params: { id: 'x' },
      }),
      listingDelete({
        request: new Request('https://ziminvoice.com/api/services/listings/x', { method: 'DELETE' }),
        env,
        params: { id: 'x' },
      }),
      listingContact({
        request: new Request('https://ziminvoice.com/api/services/listings/x/contact'),
        env,
        params: { id: 'x' },
      }),
      mineGet({ request: new Request('https://ziminvoice.com/api/services/mine'), env }),
      reportsPost({
        request: new Request('https://ziminvoice.com/api/services/reports', {
          method: 'POST',
          body: JSON.stringify({ target_type: 'listing', target_id: 'x', reason: 'spam' }),
        }),
        env,
      }),
    ];
    for (const pending of unauth) {
      expect((await pending).status).toBe(401);
    }
  });

  it('returns only the contact fields saved on the post', async () => {
    const db = new MemoryServicesD1();
    const env = envFor(db);
    const owner = await signIn(db, { id: 'u1', email: 'owner-login@example.com', display_name: 'Rudo' }, 'tok-1');
    const visitor = await signIn(db, { id: 'u2', email: 'visitor-login@example.com', display_name: 'Tariro' }, 'tok-2');
    const created = await listingsPost({
      request: new Request('https://ziminvoice.com/api/services/listings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: owner },
        body: JSON.stringify(listingBody),
      }),
      env,
    });
    const { id } = (await created.json()) as { id: string };
    const contact = await listingContact({
      request: new Request(`https://ziminvoice.com/api/services/listings/${id}/contact`, {
        headers: { Cookie: visitor },
      }),
      env,
      params: { id },
    });
    expect(contact.status).toBe(200);
    expect(await contact.json()).toEqual({
      contact_email: 'sparks@example.com',
      contact_phone: '0772000000',
    });
  });

  it('enforces ownership, self-offer rejection, and accept decline withdraw rules', async () => {
    const db = new MemoryServicesD1();
    const env = envFor(db);
    const owner = await signIn(db, { id: 'u1', email: 'owner@example.com', display_name: 'Owner' }, 'tok-1');
    const bidder = await signIn(db, { id: 'u2', email: 'bidder@example.com', display_name: 'Bidder' }, 'tok-2');
    const stranger = await signIn(db, { id: 'u3', email: 'other@example.com', display_name: 'Other' }, 'tok-3');

    const listing = await listingsPost({
      request: new Request('https://ziminvoice.com/api/services/listings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: owner },
        body: JSON.stringify(listingBody),
      }),
      env,
    });
    const listingId = ((await listing.json()) as { id: string }).id;
    const stolen = await listingPatch({
      request: new Request(`https://ziminvoice.com/api/services/listings/${listingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: bidder },
        body: JSON.stringify(listingBody),
      }),
      env,
      params: { id: listingId },
    });
    expect(stolen.status).toBe(403);

    const request = await requestsPost({
      request: new Request('https://ziminvoice.com/api/services/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: owner },
        body: JSON.stringify(requestBody),
      }),
      env,
    });
    const requestId = ((await request.json()) as { id: string }).id;

    const selfOffer = await offerPost({
      request: new Request(`https://ziminvoice.com/api/services/requests/${requestId}/offers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: owner },
        body: JSON.stringify({ message: 'I can do this myself today.', currency: 'USD' }),
      }),
      env,
      params: { id: requestId },
    });
    expect(selfOffer.status).toBe(400);

    const offer = await offerPost({
      request: new Request(`https://ziminvoice.com/api/services/requests/${requestId}/offers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: bidder },
        body: JSON.stringify({ message: 'I can replace the tap this afternoon.', proposed_amount: 75, currency: 'USD' }),
      }),
      env,
      params: { id: requestId },
    });
    expect(offer.status).toBe(201);
    const offerId = ((await offer.json()) as { id: string }).id;

    const strangerAccept = await offerPatch({
      request: new Request(`https://ziminvoice.com/api/services/offers/${offerId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: stranger },
        body: JSON.stringify({ status: 'accepted' }),
      }),
      env,
      params: { id: offerId },
    });
    expect(strangerAccept.status).toBe(403);

    const withdrawn = await offerPatch({
      request: new Request(`https://ziminvoice.com/api/services/offers/${offerId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: bidder },
        body: JSON.stringify({ status: 'withdrawn' }),
      }),
      env,
      params: { id: offerId },
    });
    expect(withdrawn.status).toBe(200);

    const second = await offerPost({
      request: new Request(`https://ziminvoice.com/api/services/requests/${requestId}/offers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: bidder },
        body: JSON.stringify({ message: 'Still available if you reopen this.', currency: 'USD' }),
      }),
      env,
      params: { id: requestId },
    });
    const secondId = ((await second.json()) as { id: string }).id;
    const accepted = await offerPatch({
      request: new Request(`https://ziminvoice.com/api/services/offers/${secondId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: owner },
        body: JSON.stringify({ status: 'accepted' }),
      }),
      env,
      params: { id: secondId },
    });
    expect(accepted.status).toBe(200);

    await requestPatch({
      request: new Request(`https://ziminvoice.com/api/services/requests/${requestId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: owner },
        body: JSON.stringify({ ...requestBody, status: 'closed' }),
      }),
      env,
      params: { id: requestId },
    });
    const closedOffer = await offerPost({
      request: new Request(`https://ziminvoice.com/api/services/requests/${requestId}/offers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: stranger },
        body: JSON.stringify({ message: 'I can still help with this job.', currency: 'USD' }),
      }),
      env,
      params: { id: requestId },
    });
    expect(closedOffer.status).toBe(409);

    const removed = await listingDelete({
      request: new Request(`https://ziminvoice.com/api/services/listings/${listingId}`, {
        method: 'DELETE',
        headers: { Cookie: owner },
      }),
      env,
      params: { id: listingId },
    });
    expect(removed.status).toBe(200);
    expect(db.listings[0].status).toBe('removed');
  });

  it('rate-limits new listings and rejects oversized or invalid input', async () => {
    const db = new MemoryServicesD1();
    const env = envFor(db);
    const cookie = await signIn(db, { id: 'u1', email: 'owner@example.com', display_name: 'Owner' }, 'tok-1');
    for (let i = 0; i < 5; i += 1) {
      const created = await listingsPost({
        request: new Request('https://ziminvoice.com/api/services/listings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({ ...listingBody, title: `Harare electrician ${i}` }),
        }),
        env,
      });
      expect(created.status).toBe(201);
    }
    const limited = await listingsPost({
      request: new Request('https://ziminvoice.com/api/services/listings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ ...listingBody, title: 'Harare electrician extra' }),
      }),
      env,
    });
    expect(limited.status).toBe(429);
    expect(((await limited.json()) as { error: string }).error).toMatch(/5 services per hour/);

    const other = await signIn(db, { id: 'u9', email: 'fresh@example.com', display_name: 'Fresh' }, 'tok-9');
    const invalid = await listingsPost({
      request: new Request('https://ziminvoice.com/api/services/listings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: other },
        body: JSON.stringify({ ...listingBody, title: 'Hi', category: 'Not a trade' }),
      }),
      env,
    });
    expect(invalid.status).toBe(400);

    const tooLong = await listingsPost({
      request: new Request('https://ziminvoice.com/api/services/listings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: other },
        body: JSON.stringify({ ...listingBody, description: `${'Rewire work. '.repeat(200)} extra` }),
      }),
      env,
    });
    expect(tooLong.status).toBe(201);
    expect(db.listings.at(-1)?.description.length).toBeLessThanOrEqual(2000);
  });

  it('returns 503 when the services tables are missing', async () => {
    const db = new MemoryServicesD1();
    db.migrated = false;
    const env = envFor(db);
    const listed = await listingsGet({
      request: new Request('https://ziminvoice.com/api/services/listings'),
      env,
    });
    expect(listed.status).toBe(503);
  });

  it('lets a signed-in user report a listing and read their own board', async () => {
    const db = new MemoryServicesD1();
    const env = envFor(db);
    const owner = await signIn(db, { id: 'u1', email: 'owner@example.com', display_name: 'Owner' }, 'tok-1');
    const reporter = await signIn(db, { id: 'u2', email: 'reporter@example.com', display_name: 'Reporter' }, 'tok-2');
    const created = await listingsPost({
      request: new Request('https://ziminvoice.com/api/services/listings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: owner },
        body: JSON.stringify(listingBody),
      }),
      env,
    });
    const { id } = (await created.json()) as { id: string };
    const report = await reportsPost({
      request: new Request('https://ziminvoice.com/api/services/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: reporter },
        body: JSON.stringify({ target_type: 'listing', target_id: id, reason: 'spam', details: 'Looks copied.' }),
      }),
      env,
    });
    expect(report.status).toBe(201);

    const mine = await mineGet({
      request: new Request('https://ziminvoice.com/api/services/mine', { headers: { Cookie: owner } }),
      env,
    });
    expect(mine.status).toBe(200);
    const board = (await mine.json()) as { listings: { id: string; contact_email: string }[] };
    expect(board.listings[0].id).toBe(id);
    expect(board.listings[0].contact_email).toBe('sparks@example.com');

    const publicRequests = await requestsGet({
      request: new Request('https://ziminvoice.com/api/services/requests'),
      env,
    });
    expect(publicRequests.status).toBe(200);
    const requestContact = await requestContactGet({
      request: new Request('https://ziminvoice.com/api/services/requests/missing/contact', {
        headers: { Cookie: reporter },
      }),
      env,
      params: { id: 'missing' },
    });
    expect(requestContact.status).toBe(404);
    const deleted = await requestDelete({
      request: new Request('https://ziminvoice.com/api/services/requests/missing', {
        method: 'DELETE',
        headers: { Cookie: owner },
      }),
      env,
      params: { id: 'missing' },
    });
    expect(deleted.status).toBe(404);
  });
});
