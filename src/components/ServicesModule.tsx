import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useBusiness } from '../context/BusinessContext';
import { useNav } from '../context/NavContext';
import { CurrencyPicker } from './ui/CurrencyPicker';
import { PageHeader } from './ui/PageHeader';
import { formatMoney } from '../utils/currencies';
import {
  SERVICE_CATEGORIES,
  buildDocumentPrefill,
  formatCardMoneyNote,
  deleteJson,
  fetchContact,
  fetchMineBoard,
  fetchPublicListings,
  fetchPublicRequests,
  postJson,
  type ContactDetails,
  type MineBoard,
  type MineListing,
  type MineRequest,
  type PublicListing,
  type PublicRequest,
  type SentOffer,
  type ServicePostInput,
  type ServicesTab,
} from '../utils/services';
import {
  Briefcase,
  Flag,
  Loader2,
  MapPin,
  Phone,
  Plus,
  Search,
} from 'lucide-react';

interface ServicesModuleProps {
  signedIn: boolean;
  publicPage?: boolean;
  onRequireSignIn: () => void;
  onOpenApp?: () => void;
}

const emptyPost = (currency: string): ServicePostInput => ({
  title: '',
  category: 'Electrical',
  location: '',
  description: '',
  rate_note: '',
  budget_note: '',
  currency,
  contact_email: '',
  contact_phone: '',
  status: 'active',
});

function formatWhen(value: number): string {
  return new Date(value).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export const ServicesModule: React.FC<ServicesModuleProps> = ({
  signedIn,
  publicPage = false,
  onRequireSignIn,
  onOpenApp,
}) => {
  const { settings } = useBusiness();
  const { openDocumentPrefill } = useNav();
  const defaultCurrency = settings.defaultCurrency || 'USD';

  const [tab, setTab] = useState<ServicesTab>('find');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [location, setLocation] = useState('');
  const [listings, setListings] = useState<PublicListing[]>([]);
  const [requests, setRequests] = useState<PublicRequest[]>([]);
  const [mine, setMine] = useState<MineBoard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [composer, setComposer] = useState<'listing' | 'request' | null>(null);
  const [editingListing, setEditingListing] = useState<MineListing | null>(null);
  const [editingRequest, setEditingRequest] = useState<MineRequest | null>(null);
  const [form, setForm] = useState<ServicePostInput>(emptyPost(defaultCurrency));
  const [saving, setSaving] = useState(false);
  const [offerFor, setOfferFor] = useState<PublicRequest | null>(null);
  const [offerMessage, setOfferMessage] = useState('');
  const [offerAmount, setOfferAmount] = useState('');
  const [offerCurrency, setOfferCurrency] = useState(defaultCurrency);
  const [contact, setContact] = useState<{ title: string; details: ContactDetails } | null>(null);
  const [report, setReport] = useState<{ type: 'listing' | 'request' | 'offer'; id: string; title: string } | null>(
    null
  );
  const [reportReason, setReportReason] = useState<'spam' | 'scam' | 'inappropriate' | 'other'>('spam');
  const [reportDetails, setReportDetails] = useState('');

  const filters = useMemo(() => ({ q: query.trim(), category, location: location.trim() }), [query, category, location]);

  const requireAccount = () => {
    if (signedIn) return true;
    onRequireSignIn();
    return false;
  };

  const flash = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 3500);
  };

  const loadPublic = async () => {
    setLoading(true);
    setError('');
    try {
      const [nextListings, nextRequests] = await Promise.all([
        fetchPublicListings(filters),
        fetchPublicRequests(filters),
      ]);
      setListings(nextListings);
      setRequests(nextRequests);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The Services board could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  const loadMine = async () => {
    if (!signedIn) {
      setMine(null);
      return;
    }
    try {
      setMine(await fetchMineBoard());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Your posts could not be loaded.');
    }
  };

  useEffect(() => {
    void loadPublic();
    // Reload when the visitor changes search filters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.q, filters.category, filters.location]);

  useEffect(() => {
    void loadMine();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);

  const openComposer = (kind: 'listing' | 'request') => {
    if (!requireAccount()) return;
    setEditingListing(null);
    setEditingRequest(null);
    setForm({
      ...emptyPost(defaultCurrency),
      status: kind === 'listing' ? 'active' : 'open',
    });
    setComposer(kind);
  };

  const openEditListing = (listing: MineListing) => {
    setComposer('listing');
    setEditingListing(listing);
    setEditingRequest(null);
    setForm({
      title: listing.title,
      category: listing.category,
      location: listing.location,
      description: listing.description,
      rate_note: listing.rate_note,
      currency: listing.currency,
      contact_email: listing.contact_email,
      contact_phone: listing.contact_phone,
      status: listing.status,
    });
  };

  const openEditRequest = (request: MineRequest) => {
    setComposer('request');
    setEditingRequest(request);
    setEditingListing(null);
    setForm({
      title: request.title,
      category: request.category,
      location: request.location,
      description: request.description,
      budget_note: request.budget_note,
      currency: request.currency,
      contact_email: request.contact_email,
      contact_phone: request.contact_phone,
      status: request.status,
    });
  };

  const saveComposer = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!composer) return;
    setSaving(true);
    setError('');
    try {
      if (composer === 'listing') {
        const payload = {
          ...form,
          rate_note: form.rate_note || '',
          status: form.status === 'paused' ? 'paused' : 'active',
        };
        if (editingListing) {
          await postJson(`/api/services/listings/${editingListing.id}`, payload, 'PATCH');
          flash('Listing updated.');
        } else {
          await postJson('/api/services/listings', payload);
          flash('Your service is now on the board.');
        }
      } else {
        const payload = {
          ...form,
          budget_note: form.budget_note || '',
          status: form.status === 'closed' ? 'closed' : 'open',
        };
        if (editingRequest) {
          await postJson(`/api/services/requests/${editingRequest.id}`, payload, 'PATCH');
          flash('Request updated.');
        } else {
          await postJson('/api/services/requests', payload);
          flash('Your request is now open.');
        }
      }
      setComposer(null);
      await Promise.all([loadPublic(), loadMine()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That post could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const removePost = async (kind: 'listings' | 'requests', id: string) => {
    if (!requireAccount()) return;
    try {
      await deleteJson(`/api/services/${kind}/${id}`);
      flash(kind === 'listings' ? 'Listing removed.' : 'Request removed.');
      await Promise.all([loadPublic(), loadMine()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That post could not be removed.');
    }
  };

  const viewContact = async (kind: 'listings' | 'requests', id: string, title: string) => {
    if (!requireAccount()) return;
    try {
      const details = await fetchContact(kind, id);
      setContact({ title, details });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Contact details could not be loaded.');
    }
  };

  const submitOffer = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!offerFor || !requireAccount()) return;
    setSaving(true);
    setError('');
    try {
      await postJson(`/api/services/requests/${offerFor.id}/offers`, {
        message: offerMessage,
        proposed_amount: offerAmount === '' ? null : Number(offerAmount),
        currency: offerCurrency,
      });
      setOfferFor(null);
      setOfferMessage('');
      setOfferAmount('');
      flash('Your offer was sent.');
      await Promise.all([loadPublic(), loadMine()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The offer could not be sent.');
    } finally {
      setSaving(false);
    }
  };

  const updateOffer = async (id: string, status: 'accepted' | 'declined' | 'withdrawn') => {
    if (!requireAccount()) return;
    try {
      await postJson(`/api/services/offers/${id}`, { status }, 'PATCH');
      flash(status === 'accepted' ? 'Offer accepted.' : status === 'declined' ? 'Offer declined.' : 'Offer withdrawn.');
      await loadMine();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The offer could not be updated.');
    }
  };

  const submitReport = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!report || !requireAccount()) return;
    setSaving(true);
    try {
      await postJson('/api/services/reports', {
        target_type: report.type,
        target_id: report.id,
        reason: reportReason,
        details: reportDetails,
      });
      setReport(null);
      setReportDetails('');
      flash('Thanks. The report was sent.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The report could not be sent.');
    } finally {
      setSaving(false);
    }
  };

  const startDocument = (
    kind: 'quote' | 'invoice',
    counterpartyName: string,
    title: string,
    description: string,
    currency: string,
    amount?: unknown,
    note?: string
  ) => {
    if (!requireAccount()) return;
    if (publicPage) {
      window.sessionStorage.setItem(
        'ziminvoice_service_prefill',
        JSON.stringify(buildDocumentPrefill({ kind, counterpartyName, title, description, currency, amount, note }))
      );
      window.location.assign('/');
      return;
    }
    openDocumentPrefill(
      buildDocumentPrefill({ kind, counterpartyName, title, description, currency, amount, note })
    );
  };

  return (
    <div className={publicPage ? 'safe-page min-h-dvh bg-[#f4f7f8] text-[#172b3d]' : ''}>
      {publicPage && (
        <header className="border-b border-[#e7edf1] bg-white">
          <div className="max-w-[1100px] mx-auto px-4 py-4 flex items-center justify-between gap-3">
            <a href="/" className="flex items-center gap-2.5 no-underline">
              <span className="w-10 h-10 rounded-[11px] bg-[#16a477] grid place-items-center text-white font-black">Z</span>
              <span>
                <span className="block text-[18px] font-extrabold text-[#10243a] leading-none">ZimInvoice</span>
                <span className="block text-[10px] tracking-[1.3px] text-[#718096] font-medium">SERVICES BOARD</span>
              </span>
            </a>
            <div className="flex items-center gap-2">
              {onOpenApp && (
                <button type="button" onClick={onOpenApp} className="btn-secondary min-h-11">
                  Sign in
                </button>
              )}
            </div>
          </div>
        </header>
      )}

      <div className={publicPage ? 'max-w-[1100px] mx-auto px-4 py-6' : ''}>
        <PageHeader
          badge="I know a guy"
          title="Services"
          subtitle="Find a tradesperson or post a job. Anyone can browse. Sign in to post, reply, report, or see contact details. ZimInvoice only connects people."
          actions={
            <>
              <button type="button" className="btn-secondary min-h-11" onClick={() => openComposer('request')}>
                Post a request
              </button>
              <button type="button" className="btn-primary min-h-11" onClick={() => openComposer('listing')}>
                <Plus className="w-4 h-4" />
                Post a service
              </button>
            </>
          }
        />

        <div className="mt-5 flex flex-wrap gap-2">
          {(
            [
              ['find', 'Find a Service'],
              ['requests', 'Open Requests'],
              ['mine', 'My Posts & Offers'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (id === 'mine' && !requireAccount()) return;
                setTab(id);
              }}
              className={`min-h-11 px-4 rounded-full text-xs font-bold border cursor-pointer ${
                tab === id
                  ? 'bg-[#10243a] text-white border-[#10243a]'
                  : 'bg-white text-[#536577] border-[#e7edf1]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab !== 'mine' && (
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            <label className="relative">
              <Search className="w-4 h-4 absolute left-3 top-3.5 text-[#98a6b0]" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search title or description"
                className="input-modern services-search"
              />
            </label>
            <select value={category} onChange={(event) => setCategory(event.target.value)} className="input-modern">
              <option value="">All categories</option>
              {SERVICE_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <input
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              placeholder="Town or area"
              className="input-modern"
            />
          </div>
        )}

        {error && (
          <div role="alert" className="mt-4 bg-[#ffeded] border border-[#f3c7c7] text-[#b34545] text-xs rounded-[14px] p-3.5">
            {error}
          </div>
        )}
        {notice && (
          <div role="status" className="mt-4 bg-[#e9f8f2] border border-[#c3ebd9] text-[#0e805d] text-xs rounded-[14px] p-3.5">
            {notice}
          </div>
        )}

        {loading && tab !== 'mine' ? (
          <div className="flex items-center gap-2 text-sm text-[#718096] font-medium py-16 justify-center">
            <Loader2 className="w-4 h-4 animate-spin text-[#16a477]" />
            Loading the board…
          </div>
        ) : tab === 'find' ? (
          <ListingGrid
            listings={listings}
            onContact={(item) => void viewContact('listings', item.id, item.title)}
            onReport={(item) => {
              if (!requireAccount()) return;
              setReport({ type: 'listing', id: item.id, title: item.title });
            }}
            onQuote={(item) =>
              startDocument('quote', item.owner_name, item.title, item.description, item.currency, null, item.rate_note)
            }
            onInvoice={(item) =>
              startDocument('invoice', item.owner_name, item.title, item.description, item.currency, null, item.rate_note)
            }
            onPost={() => openComposer('listing')}
          />
        ) : tab === 'requests' ? (
          <RequestGrid
            requests={requests}
            onOffer={(item) => {
              if (!requireAccount()) return;
              if (item.is_mine) {
                setError('You cannot offer on your own request.');
                return;
              }
              setOfferFor(item);
              setOfferCurrency(item.currency || defaultCurrency);
            }}
            onContact={(item) => void viewContact('requests', item.id, item.title)}
            onReport={(item) => {
              if (!requireAccount()) return;
              setReport({ type: 'request', id: item.id, title: item.title });
            }}
            onQuote={(item) =>
              startDocument('quote', item.owner_name, item.title, item.description, item.currency, null, item.budget_note)
            }
            onInvoice={(item) =>
              startDocument(
                'invoice',
                item.owner_name,
                item.title,
                item.description,
                item.currency,
                null,
                item.budget_note
              )
            }
            onPost={() => openComposer('request')}
          />
        ) : (
          <MineBoardView
            mine={mine}
            signedIn={signedIn}
            onSignIn={onRequireSignIn}
            onPost={() => openComposer('listing')}
            onEditListing={openEditListing}
            onEditRequest={openEditRequest}
            onRemoveListing={(id) => void removePost('listings', id)}
            onRemoveRequest={(id) => void removePost('requests', id)}
            onOfferAction={(id, status) => void updateOffer(id, status)}
            onReport={(type, id, title) => setReport({ type, id, title })}
            onQuote={startDocument}
            onInvoice={startDocument}
          />
        )}
      </div>

      {composer && (
        <Modal title={composer === 'listing' ? (editingListing ? 'Edit service' : 'Post a service') : editingRequest ? 'Edit request' : 'Post a request'} onClose={() => setComposer(null)}>
          <form onSubmit={(event) => void saveComposer(event)} className="grid gap-3">
            <input className="input-modern" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Title" required />
            <select className="input-modern" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
              {SERVICE_CATEGORIES.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
            <input className="input-modern" value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} placeholder="Town or area" required />
            <textarea className="input-modern min-h-28" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Describe the work" required />
            {composer === 'listing' ? (
              <input className="input-modern" value={form.rate_note || ''} onChange={(event) => setForm({ ...form, rate_note: event.target.value })} placeholder="Rate note, e.g. From USD 40 a call-out" />
            ) : (
              <input className="input-modern" value={form.budget_note || ''} onChange={(event) => setForm({ ...form, budget_note: event.target.value })} placeholder="Budget note, e.g. Around USD 200" />
            )}
            <CurrencyPicker value={form.currency} onChange={(code) => setForm({ ...form, currency: code })} label="Currency" />
            <div className="grid gap-1">
              <input className="input-modern" value={form.contact_email} onChange={(event) => setForm({ ...form, contact_email: event.target.value })} placeholder="Contact email shown only to signed-in users" />
              <p className="text-[11px] text-[#718096] m-0">
                Optional. Leave blank unless you want signed-in users to see this email.
              </p>
            </div>
            <input className="input-modern" value={form.contact_phone} onChange={(event) => setForm({ ...form, contact_phone: event.target.value })} placeholder="Contact phone shown only to signed-in users" />
            {editingListing && (
              <select className="input-modern" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
              </select>
            )}
            {editingRequest && (
              <select className="input-modern" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
                <option value="open">Open</option>
                <option value="closed">Closed</option>
              </select>
            )}
            <p className="text-[11px] text-[#718096] m-0">
              Contact details stay hidden from public browsing. Your login email is never published unless you type it here.
            </p>
            <button type="submit" disabled={saving} className="btn-primary min-h-11">
              {saving ? 'Saving…' : 'Save'}
            </button>
          </form>
        </Modal>
      )}

      {offerFor && (
        <Modal title={`I can do this: ${offerFor.title}`} onClose={() => setOfferFor(null)}>
          <form onSubmit={(event) => void submitOffer(event)} className="grid gap-3">
            <textarea className="input-modern min-h-28" value={offerMessage} onChange={(event) => setOfferMessage(event.target.value)} placeholder="How you can help, and when you are free" required />
            <input className="input-modern" inputMode="decimal" value={offerAmount} onChange={(event) => setOfferAmount(event.target.value)} placeholder="Proposed amount (optional)" />
            <CurrencyPicker value={offerCurrency} onChange={setOfferCurrency} label="Currency" />
            <button type="submit" disabled={saving} className="btn-primary min-h-11">
              {saving ? 'Sending…' : 'Send offer'}
            </button>
          </form>
        </Modal>
      )}

      {contact && (
        <Modal title={`Contact for ${contact.title}`} onClose={() => setContact(null)}>
          <div className="grid gap-2 text-sm text-[#172b3d]">
            <p className="m-0 flex items-center gap-2">
              <Phone className="w-4 h-4 text-[#16a477]" />
              {contact.details.contact_phone || 'No phone number was saved on this post.'}
            </p>
            <p className="m-0">{contact.details.contact_email || 'No email address was saved on this post.'}</p>
            <p className="text-[11px] text-[#718096] m-0">These are only the details the poster chose to save. Login emails are not shown automatically.</p>
          </div>
        </Modal>
      )}

      {report && (
        <Modal title={`Report ${report.title}`} onClose={() => setReport(null)}>
          <form onSubmit={(event) => void submitReport(event)} className="grid gap-3">
            <select className="input-modern" value={reportReason} onChange={(event) => setReportReason(event.target.value as typeof reportReason)}>
              <option value="spam">Spam</option>
              <option value="scam">Scam</option>
              <option value="inappropriate">Inappropriate</option>
              <option value="other">Other</option>
            </select>
            <textarea className="input-modern min-h-24" value={reportDetails} onChange={(event) => setReportDetails(event.target.value)} placeholder="Optional details" />
            <button type="submit" disabled={saving} className="btn-primary min-h-11">
              {saving ? 'Sending…' : 'Send report'}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
};

const ListingGrid: React.FC<{
  listings: PublicListing[];
  onContact: (item: PublicListing) => void;
  onReport: (item: PublicListing) => void;
  onQuote: (item: PublicListing) => void;
  onInvoice: (item: PublicListing) => void;
  onPost: () => void;
}> = ({ listings, onContact, onReport, onQuote, onInvoice, onPost }) => {
  if (!listings.length) {
    return (
      <EmptyState
        title="No services posted yet"
        detail="When someone lists electrical, plumbing, transport, or other work, it will show here. Nothing on this board is a sample business."
        action="Post a service"
        onAction={onPost}
      />
    );
  }
  return (
    <div className="mt-5 grid gap-3 md:grid-cols-2">
      {listings.map((item) => (
        <article key={item.id} className="card-modern p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="m-0 text-[11px] font-bold uppercase tracking-wider text-[#0e805d]">{item.category}</p>
              <h2 className="m-0 mt-1 text-base font-extrabold text-[#10243a]">{item.title}</h2>
            </div>
            <span className="text-[11px] text-[#718096]">{formatWhen(item.created_at)}</span>
          </div>
          <p className="mt-2 mb-0 text-sm text-[#536577] leading-relaxed">{item.description}</p>
          <p className="mt-3 mb-0 text-xs text-[#718096] flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5" />
            {item.location} · {item.owner_name}
            {formatCardMoneyNote(item.rate_note, item.currency)
              ? ` · ${formatCardMoneyNote(item.rate_note, item.currency)}`
              : ''}
          </p>
          <CardActions
            contact={item.has_contact}
            onContact={() => onContact(item)}
            onReport={() => onReport(item)}
            onQuote={() => onQuote(item)}
            onInvoice={() => onInvoice(item)}
          />
        </article>
      ))}
    </div>
  );
};

const RequestGrid: React.FC<{
  requests: PublicRequest[];
  onOffer: (item: PublicRequest) => void;
  onContact: (item: PublicRequest) => void;
  onReport: (item: PublicRequest) => void;
  onQuote: (item: PublicRequest) => void;
  onInvoice: (item: PublicRequest) => void;
  onPost: () => void;
}> = ({ requests, onOffer, onContact, onReport, onQuote, onInvoice, onPost }) => {
  if (!requests.length) {
    return (
      <EmptyState
        title="No open requests"
        detail="Post the job you need done. People nearby can reply with I can do this. The board starts empty on purpose."
        action="Post a request"
        onAction={onPost}
      />
    );
  }
  return (
    <div className="mt-5 grid gap-3 md:grid-cols-2">
      {requests.map((item) => (
        <article key={item.id} className="card-modern p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="m-0 text-[11px] font-bold uppercase tracking-wider text-[#0e805d]">{item.category}</p>
              <h2 className="m-0 mt-1 text-base font-extrabold text-[#10243a]">{item.title}</h2>
            </div>
            <span className="text-[11px] text-[#718096]">{item.offer_count} offer{item.offer_count === 1 ? '' : 's'}</span>
          </div>
          <p className="mt-2 mb-0 text-sm text-[#536577] leading-relaxed">{item.description}</p>
          <p className="mt-3 mb-0 text-xs text-[#718096] flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5" />
            {item.location} · {item.owner_name}
            {formatCardMoneyNote(item.budget_note, item.currency)
              ? ` · ${formatCardMoneyNote(item.budget_note, item.currency)}`
              : ''}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn-primary min-h-11" onClick={() => onOffer(item)}>
              I can do this
            </button>
          </div>
          <CardActions
            contact={item.has_contact}
            onContact={() => onContact(item)}
            onReport={() => onReport(item)}
            onQuote={() => onQuote(item)}
            onInvoice={() => onInvoice(item)}
          />
        </article>
      ))}
    </div>
  );
};

const MineBoardView: React.FC<{
  mine: MineBoard | null;
  signedIn: boolean;
  onSignIn: () => void;
  onPost: () => void;
  onEditListing: (listing: MineListing) => void;
  onEditRequest: (request: MineRequest) => void;
  onRemoveListing: (id: string) => void;
  onRemoveRequest: (id: string) => void;
  onOfferAction: (id: string, status: 'accepted' | 'declined' | 'withdrawn') => void;
  onReport: (type: 'listing' | 'request' | 'offer', id: string, title: string) => void;
  onQuote: (
    kind: 'quote' | 'invoice',
    counterpartyName: string,
    title: string,
    description: string,
    currency: string,
    amount?: unknown,
    note?: string
  ) => void;
  onInvoice: (
    kind: 'quote' | 'invoice',
    counterpartyName: string,
    title: string,
    description: string,
    currency: string,
    amount?: unknown,
    note?: string
  ) => void;
}> = ({
  mine,
  signedIn,
  onSignIn,
  onPost,
  onEditListing,
  onEditRequest,
  onRemoveListing,
  onRemoveRequest,
  onOfferAction,
  onReport,
  onQuote,
  onInvoice,
}) => {
  if (!signedIn) {
    return (
      <EmptyState
        title="Sign in to see your posts"
        detail="Your listings, requests, and offers stay with your ZimInvoice account."
        action="Sign in"
        onAction={onSignIn}
      />
    );
  }
  if (!mine) {
    return (
      <div className="flex items-center gap-2 text-sm text-[#718096] font-medium py-16 justify-center">
        <Loader2 className="w-4 h-4 animate-spin text-[#16a477]" />
        Loading your posts…
      </div>
    );
  }
  const empty = !mine.listings.length && !mine.requests.length && !mine.offers.length;
  if (empty) {
    return (
      <EmptyState
        title="You have not posted yet"
        detail="List a service you offer, or post a request for work you need done."
        action="Post a service"
        onAction={onPost}
      />
    );
  }

  return (
    <div className="mt-5 grid gap-5">
      <section>
        <h2 className="text-sm font-extrabold text-[#10243a] mb-3">Your services</h2>
        <div className="grid gap-3">
          {mine.listings.map((listing) => (
            <article key={listing.id} className="card-modern p-4">
              <div className="flex justify-between gap-3">
                <h3 className="m-0 text-sm font-bold text-[#10243a]">{listing.title}</h3>
                <span className="badge bg-[#eef3f6] text-[#536577]">{listing.status}</span>
              </div>
              <p className="mt-2 mb-0 text-xs text-[#718096]">{listing.category} · {listing.location}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="btn-secondary min-h-11" onClick={() => onEditListing(listing)}>Edit</button>
                <button type="button" className="btn-ghost min-h-11" onClick={() => onRemoveListing(listing.id)}>Remove</button>
                <button type="button" className="btn-ghost min-h-11" onClick={() => onReport('listing', listing.id, listing.title)}>
                  <Flag className="w-3.5 h-3.5" /> Report
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section>
        <h2 className="text-sm font-extrabold text-[#10243a] mb-3">Your requests</h2>
        <div className="grid gap-3">
          {mine.requests.map((request) => (
            <article key={request.id} className="card-modern p-4">
              <div className="flex justify-between gap-3">
                <h3 className="m-0 text-sm font-bold text-[#10243a]">{request.title}</h3>
                <span className="badge bg-[#eef3f6] text-[#536577]">{request.status}</span>
              </div>
              <p className="mt-2 mb-3 text-xs text-[#718096]">{request.offers.length} offer{request.offers.length === 1 ? '' : 's'}</p>
              <div className="grid gap-2">
                {request.offers.map((offer) => (
                  <div key={offer.id} className="rounded-[10px] border border-[#e7edf1] p-3">
                    <p className="m-0 text-xs font-bold text-[#10243a]">{offer.bidder_name || 'Bidder'} · {offer.status}</p>
                    <p className="mt-1 mb-0 text-xs text-[#536577]">{offer.message}</p>
                    {typeof offer.proposed_amount === 'number' && (
                      <p className="mt-1 mb-0 text-xs text-[#0e805d]">{formatMoney(offer.proposed_amount, offer.currency)}</p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2">
                      {offer.status === 'pending' && (
                        <>
                          <button type="button" className="btn-primary min-h-11" onClick={() => onOfferAction(offer.id, 'accepted')}>Accept</button>
                          <button type="button" className="btn-secondary min-h-11" onClick={() => onOfferAction(offer.id, 'declined')}>Decline</button>
                        </>
                      )}
                      {offer.status === 'accepted' && (
                        <>
                          <button
                            type="button"
                            className="btn-secondary min-h-11"
                            onClick={() =>
                              onQuote('quote', offer.bidder_name || 'Customer', request.title, offer.message, offer.currency, offer.proposed_amount)
                            }
                          >
                            Create Quote
                          </button>
                          <button
                            type="button"
                            className="btn-primary min-h-11"
                            onClick={() =>
                              onInvoice('invoice', offer.bidder_name || 'Customer', request.title, offer.message, offer.currency, offer.proposed_amount)
                            }
                          >
                            Create Invoice
                          </button>
                        </>
                      )}
                      <button type="button" className="btn-ghost min-h-11" onClick={() => onReport('offer', offer.id, request.title)}>
                        <Flag className="w-3.5 h-3.5" /> Report
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="btn-secondary min-h-11" onClick={() => onEditRequest(request)}>Edit</button>
                <button type="button" className="btn-ghost min-h-11" onClick={() => onRemoveRequest(request.id)}>Remove</button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section>
        <h2 className="text-sm font-extrabold text-[#10243a] mb-3">Offers you sent</h2>
        <div className="grid gap-3">
          {mine.offers.map((offer: SentOffer) => (
            <article key={offer.id} className="card-modern p-4">
              <h3 className="m-0 text-sm font-bold text-[#10243a]">{offer.request_title}</h3>
              <p className="mt-1 mb-0 text-xs text-[#718096]">
                {offer.request_owner_name} · {offer.request_location} · {offer.status}
              </p>
              <p className="mt-2 mb-0 text-xs text-[#536577]">{offer.message}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {offer.status === 'pending' && (
                  <button type="button" className="btn-secondary min-h-11" onClick={() => onOfferAction(offer.id, 'withdrawn')}>
                    Withdraw
                  </button>
                )}
                {offer.status === 'accepted' && (
                  <>
                    <button
                      type="button"
                      className="btn-secondary min-h-11"
                      onClick={() =>
                        onQuote('quote', offer.request_owner_name, offer.request_title, offer.message, offer.currency, offer.proposed_amount)
                      }
                    >
                      Create Quote
                    </button>
                    <button
                      type="button"
                      className="btn-primary min-h-11"
                      onClick={() =>
                        onInvoice('invoice', offer.request_owner_name, offer.request_title, offer.message, offer.currency, offer.proposed_amount)
                      }
                    >
                      Create Invoice
                    </button>
                  </>
                )}
                <button type="button" className="btn-ghost min-h-11" onClick={() => onReport('offer', offer.id, offer.request_title)}>
                  <Flag className="w-3.5 h-3.5" /> Report
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
};

const CardActions: React.FC<{
  contact: boolean;
  onContact: () => void;
  onReport: () => void;
  onQuote: () => void;
  onInvoice: () => void;
}> = ({ contact, onContact, onReport, onQuote, onInvoice }) => (
  <div className="mt-3 flex flex-wrap gap-2">
    {contact && (
      <button type="button" className="btn-secondary min-h-11" onClick={onContact}>
        View contact
      </button>
    )}
    <button type="button" className="btn-secondary min-h-11" onClick={onQuote}>
      Create Quote
    </button>
    <button type="button" className="btn-secondary min-h-11" onClick={onInvoice}>
      Create Invoice
    </button>
    <button type="button" className="btn-ghost min-h-11" onClick={onReport}>
      <Flag className="w-3.5 h-3.5" />
      Report
    </button>
  </div>
);

const EmptyState: React.FC<{ title: string; detail: string; action: string; onAction: () => void }> = ({
  title,
  detail,
  action,
  onAction,
}) => (
  <div className="card-modern mt-5 p-8 text-center">
    <div className="w-11 h-11 mx-auto rounded-[11px] bg-[#e9f8f2] grid place-items-center text-[#0e805d]">
      <Briefcase className="w-5 h-5" />
    </div>
    <h2 className="mt-3 mb-1 text-base font-extrabold text-[#10243a]">{title}</h2>
    <p className="m-0 text-sm text-[#718096] leading-relaxed">{detail}</p>
    <button type="button" className="btn-primary min-h-11 mt-4" onClick={onAction}>
      {action}
    </button>
  </div>
);

const Modal: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) =>
  createPortal(
    <div className="fixed inset-0 z-[100] grid place-items-end sm:place-items-center bg-[#10243a]/40 p-0 sm:p-4">
      <div className="w-full sm:max-w-lg bg-white rounded-t-[18px] sm:rounded-[18px] p-5 shadow-[0_12px_34px_rgba(16,36,58,0.16)] max-h-[90dvh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 className="m-0 text-base font-extrabold text-[#10243a]">{title}</h2>
          <button type="button" className="btn-ghost min-h-11" onClick={onClose}>
            Close
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
