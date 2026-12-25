import { currencyInfo } from './currencies';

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

export type ServicesTab = 'find' | 'requests' | 'mine';

export interface PublicListing {
  id: string;
  title: string;
  category: string;
  location: string;
  description: string;
  rate_note: string;
  currency: string;
  owner_name: string;
  has_contact: boolean;
  is_mine: boolean;
  created_at: number;
}

export interface PublicRequest {
  id: string;
  title: string;
  category: string;
  location: string;
  description: string;
  budget_note: string;
  currency: string;
  owner_name: string;
  offer_count: number;
  has_contact: boolean;
  is_mine: boolean;
  created_at: number;
}

export interface MineListing {
  id: string;
  title: string;
  category: string;
  location: string;
  description: string;
  rate_note: string;
  currency: string;
  contact_email: string;
  contact_phone: string;
  status: 'active' | 'paused' | 'removed';
  created_at: number;
  updated_at: number;
}

export interface MineOffer {
  id: string;
  message: string;
  proposed_amount: number | null;
  currency: string;
  status: 'pending' | 'accepted' | 'declined' | 'withdrawn';
  created_at: number;
  updated_at: number;
  bidder_name?: string;
}

export interface MineRequest {
  id: string;
  title: string;
  category: string;
  location: string;
  description: string;
  budget_note: string;
  currency: string;
  contact_email: string;
  contact_phone: string;
  status: 'open' | 'closed' | 'removed';
  created_at: number;
  updated_at: number;
  offers: MineOffer[];
}

export interface SentOffer {
  id: string;
  request_id: string;
  message: string;
  proposed_amount: number | null;
  currency: string;
  status: 'pending' | 'accepted' | 'declined' | 'withdrawn';
  created_at: number;
  updated_at: number;
  request_title: string;
  request_category: string;
  request_location: string;
  request_status: string;
  request_currency: string;
  request_owner_name: string;
}

export interface MineBoard {
  listings: MineListing[];
  requests: MineRequest[];
  offers: SentOffer[];
}

export interface ContactDetails {
  contact_email: string;
  contact_phone: string;
}

export interface DocumentPrefill {
  kind: 'quote' | 'invoice';
  counterpartyName: string;
  title: string;
  description: string;
  currency: string;
  amount: number | null;
}

export interface ServicePostInput {
  title: string;
  category: string;
  location: string;
  description: string;
  rate_note?: string;
  budget_note?: string;
  currency: string;
  contact_email: string;
  contact_phone: string;
  status?: string;
}

const PRIVATE_KEYS = ['contact_email', 'contact_phone', 'email', 'login_email', 'poster_email'];

export function isServicesPath(pathname: string): boolean {
  return pathname === '/services' || pathname === '/services/';
}

export function publicPayloadLeaksPrivate(payload: unknown): boolean {
  const text = JSON.stringify(payload);
  return PRIVATE_KEYS.some((key) => text.includes(`"${key}"`));
}

export function parseNumericAmount(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return Math.round(value * 100) / 100;
  }
  if (typeof value !== 'string') return null;
  const match = value.replace(/,/g, '').match(/(\d+(?:\.\d{1,2})?)/);
  if (!match) return null;
  const amount = Number(match[1]);
  return Number.isFinite(amount) ? amount : null;
}

export function buildDocumentPrefill(input: {
  kind: 'quote' | 'invoice';
  counterpartyName: string;
  title: string;
  description: string;
  currency?: string;
  amount?: unknown;
  note?: string;
}): DocumentPrefill {
  const currency = currencyInfo(input.currency || 'USD').code;
  const amount = parseNumericAmount(input.amount) ?? parseNumericAmount(input.note);
  return {
    kind: input.kind,
    counterpartyName: input.counterpartyName.trim() || 'Customer',
    title: input.title.trim(),
    description: input.description.trim(),
    currency,
    amount,
  };
}

export function matchClientIdByName(
  clients: { id: string; name: string }[],
  name: string
): string {
  const needle = name.trim().toLowerCase();
  if (!needle) return '';
  return clients.find((client) => client.name.trim().toLowerCase() === needle)?.id || '';
}

export function prefillLineDescription(prefill: DocumentPrefill): string {
  if (prefill.title && prefill.description && prefill.description !== prefill.title) {
    return `${prefill.title} — ${prefill.description}`;
  }
  return prefill.title || prefill.description;
}

export function formatCardMoneyNote(note: string | undefined, currency: string | undefined): string {
  const trimmedNote = (note || '').trim();
  const code = (currency || '').trim().toUpperCase();
  if (!trimmedNote) return code;
  if (!code) return trimmedNote;
  if (trimmedNote.toUpperCase().includes(code)) return trimmedNote;
  return `${trimmedNote} · ${code}`;
}

export function prefillNotes(prefill: DocumentPrefill, matchedClient: boolean): string {
  const title = prefill.title.trim();
  const lead = title ? `From Services: ${title}` : 'From Services';
  const punctuated = /[.!?]$/.test(lead) ? lead : `${lead}.`;
  if (!matchedClient && prefill.counterpartyName) {
    return `${punctuated} Suggested customer: ${prefill.counterpartyName}. Add them under Customers if needed.`;
  }
  return punctuated;
}

async function readApi<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(body.error || 'The Services board could not complete that request.');
  }
  return body;
}

export async function fetchPublicListings(filters: {
  q?: string;
  category?: string;
  location?: string;
}): Promise<PublicListing[]> {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.category) params.set('category', filters.category);
  if (filters.location) params.set('location', filters.location);
  const query = params.toString();
  const response = await fetch(`/api/services/listings${query ? `?${query}` : ''}`, {
    credentials: 'same-origin',
  });
  const body = await readApi<{ listings: PublicListing[] }>(response);
  return body.listings || [];
}

export async function fetchPublicRequests(filters: {
  q?: string;
  category?: string;
  location?: string;
}): Promise<PublicRequest[]> {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.category) params.set('category', filters.category);
  if (filters.location) params.set('location', filters.location);
  const query = params.toString();
  const response = await fetch(`/api/services/requests${query ? `?${query}` : ''}`, {
    credentials: 'same-origin',
  });
  const body = await readApi<{ requests: PublicRequest[] }>(response);
  return body.requests || [];
}

export async function fetchMineBoard(): Promise<MineBoard> {
  const response = await fetch('/api/services/mine', { credentials: 'same-origin' });
  return readApi<MineBoard>(response);
}

export async function fetchContact(
  kind: 'listings' | 'requests',
  id: string
): Promise<ContactDetails> {
  const response = await fetch(`/api/services/${kind}/${encodeURIComponent(id)}/contact`, {
    credentials: 'same-origin',
  });
  return readApi<ContactDetails>(response);
}

export async function postJson<T>(url: string, body: unknown, method = 'POST'): Promise<T> {
  const response = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return readApi<T>(response);
}

export async function deleteJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { method: 'DELETE', credentials: 'same-origin' });
  return readApi<T>(response);
}
