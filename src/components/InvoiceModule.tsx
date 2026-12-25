import React, { useEffect, useState } from 'react';
import { useUnsavedDraft } from '../utils/unsaved-draft';
import { useBusiness } from '../context/BusinessContext';
import { useNav } from '../context/NavContext';
import { matchClientIdByName, prefillLineDescription, prefillNotes } from '../utils/services';
import { Invoice, InvoiceItem, CurrencyCode } from '../types';
import { minorUnits } from '../utils/currencies';
import { CurrencyPicker } from './ui/CurrencyPicker';
import { RateHint } from './ui/RatePanel';
import { Plus, Trash2, Search, FileText, Send, CreditCard, Eye, AlertCircle, RefreshCw, X, Check, Pencil, CheckCircle2, Loader2, Download, Copy, Bell, Sparkles } from 'lucide-react';
import { LazyDocumentTemplates as DocumentTemplates } from './LazyDocumentTemplates';
import { ReminderPanel } from './ReminderPanel';
import { ConfirmDialog } from './ui/ConfirmDialog';
import {
  generatePaymentReminder,
  sendBusinessEmail,
  isEmailConfigured,
} from '../utils/email-service';
import { downloadCsv } from '../utils/export';
import { suggestInvoiceItems, type AIInvoiceSuggestion } from '../utils/ai-helpers';
import { PAYMENT_METHODS } from '../utils/payment-methods';
import {
  addRepeatInterval,
  buildPaymentLink,
  buildReceiptText,
  buildShareSummary,
  computeDocumentTotals,
  dueDateFromTerms,
  lineAmounts,
  nextFreeNumber,
  rateOr,
  reminderAgeLabel,
  roundMoney,
  seriesAfterUse,
  sumPaymentsForInvoice,
  validateDocumentDraft,
  validatePaymentAmount,
  type RepeatInterval,
} from '../utils/billing';

export const InvoiceModule: React.FC = () => {
  const {
    invoices,
    clients,
    inventory,
    saveInvoice,
    saveSettings,
    removeInvoice,
    updateInvoiceStatus,
    recordPayment,
    payments,
    settings
  } = useBusiness();
  const { intent, clearIntent, selectedInvoiceId, clearSelectedInvoice, pendingDocument, clearPendingDocument } = useNav();

  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'draft' | 'sent' | 'paid' | 'overdue'>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedInvoiceForPreview, setSelectedInvoiceForPreview] = useState<Invoice | null>(null);
  const [showReminders, setShowReminders] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; number: string } | null>(null);

  // Form states
  const [clientId, setClientId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('INV-' + Date.now().toString().slice(-5));
  const [issueDate, setIssueDate] = useState(new Date().toISOString().split('T')[0]);
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]); // 15 Days
  const [currency, setCurrency] = useState<CurrencyCode>(settings.defaultCurrency as CurrencyCode || 'USD');
  const [notes, setNotes] = useState('');
  const [vatEnabled, setVatEnabled] = useState(true);
  const [repeatInterval, setRepeatInterval] = useState<'none' | RepeatInterval>('none');
  const [lineItems, setLineItems] = useState<InvoiceItem[]>([
    { id: "1", description: "", quantity: 1, price: 0, taxRate: rateOr(settings.defaultTaxRate, 15), discountPercent: 0 }
  ]);
  const [draftPrompt, setDraftPrompt] = useState('');
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftError, setDraftError] = useState('');
  const [draftSuggestions, setDraftSuggestions] = useState<AIInvoiceSuggestion[] | null>(null);

  // Payment record subform modal state
  const [activePaymentInvoice, setActivePaymentInvoice] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payMethod, setPayMethod] = useState<string>(PAYMENT_METHODS[3]);
  const [payRef, setPayRef] = useState('');

  // AI-Reminder Dialog states
  const [aiReminderInvoice, setAiReminderInvoice] = useState<Invoice | null>(null);
  const [isAiDrafting, setIsAiDrafting] = useState(false);
  const [aiDraftSubject, setAiDraftSubject] = useState('');
  const [aiDraftBody, setAiDraftBody] = useState('');
  const [emailStatusMessage, setEmailStatusMessage] = useState('');
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [errorLocal, setErrorLocal] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [successLocal, setSuccessLocal] = useState('');

  useUnsavedDraft(
    'invoice-editor',
    showAddForm || activePaymentInvoice !== null || aiReminderInvoice !== null
  );

  const flashSuccess = (msg: string) => {
    setSuccessLocal(msg);
    setTimeout(() => setSuccessLocal(''), 3500);
  };

  // Core filter logic
  const filteredInvoices = invoices.filter(i => {
    const matchesSearch = i.invoiceNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          i.clientName.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesFilter = filterStatus === 'all' || i.status === filterStatus;
    return matchesSearch && matchesFilter;
  });

  // Load selected stock specs
  const handleItemSelect = (index: number, itemId: string) => {
    const item = inventory.find(i => i.id === itemId);
    if (!item) return;

    const updated = [...lineItems];
    updated[index] = {
      ...updated[index],
      description: item.name,
      price: item.price,
      taxRate: rateOr(item.taxRate, rateOr(settings.defaultTaxRate, 15)),
      discountPercent: updated[index].discountPercent || 0,
      sku: item.sku
    };
    setLineItems(updated);
  };

  const addLine = () => {
    setLineItems([...lineItems, { id: Date.now().toString(), description: "", quantity: 1, price: 0, taxRate: rateOr(settings.defaultTaxRate, 15), discountPercent: 0 }]);
  };

  const removeLine = (index: number) => {
    setLineItems(lineItems.filter((_, i) => i !== index));
  };

  const handleLineValueChange = (index: number, field: keyof InvoiceItem, val: any) => {
    const updated = [...lineItems];
    updated[index] = {
      ...updated[index],
      [field]: val
    };
    setLineItems(updated);
  };

  const resetForm = () => {
    setEditingId(null);
    setClientId('');
    setInvoiceNumber(
      nextFreeNumber(
        settings.invoicePrefix || 'INV-',
        settings.nextInvoiceNumber || 1,
        invoices.map((invoice) => invoice.invoiceNumber)
      ).number
    );
    const issued = new Date().toISOString().split('T')[0];
    setIssueDate(issued);
    setDueDate(dueDateFromTerms(issued, 15));
    setCurrency((settings.defaultCurrency as CurrencyCode) || 'USD');
    setNotes(settings.paymentInstructions || '');
    setVatEnabled(true);
    setRepeatInterval('none');
    setLineItems([{ id: '1', description: '', quantity: 1, price: 0, taxRate: rateOr(settings.defaultTaxRate, 15), discountPercent: 0 }]);
    setDraftPrompt('');
    setDraftError('');
    setDraftSuggestions(null);
    setShowAddForm(false);
    setErrorLocal('');
  };

  const requestSuggestedLines = async () => {
    setDraftError('');
    setDraftSuggestions(null);
    setDraftBusy(true);
    try {
      const suggested = await suggestInvoiceItems(draftPrompt, {
        currency,
        businessName: settings.businessName,
        defaultTaxRate: rateOr(settings.defaultTaxRate, 15),
        aiEndpointUrl: settings.aiEndpointUrl,
        aiApiKey: settings.aiApiKey,
        aiModel: settings.aiModel,
      });
      setDraftSuggestions(suggested);
    } catch (err) {
      setDraftError(err instanceof Error ? err.message : 'Could not suggest invoice lines.');
    } finally {
      setDraftBusy(false);
    }
  };

  const addSuggestedLines = () => {
    if (!draftSuggestions?.length) return;
    const stamp = Date.now().toString();
    const next = draftSuggestions.map((item, index) => ({
      id: `ai_${stamp}_${index}`,
      description: item.description,
      quantity: item.quantity,
      price: item.price,
      taxRate: item.taxRate,
      discountPercent: 0,
    }));
    const onlyBlank =
      lineItems.length === 1 && !lineItems[0].description.trim() && !lineItems[0].price;
    setLineItems(onlyBlank ? next : [...lineItems, ...next]);
    setDraftSuggestions(null);
    setDraftPrompt('');
  };

  const openCreate = () => {
    resetForm();
    setShowAddForm(true);
  };

  useEffect(() => {
    if (intent !== 'new-invoice') return;
    openCreate();
    clearIntent();
  }, [intent, clearIntent]);

  useEffect(() => {
    if (!pendingDocument || pendingDocument.kind !== 'invoice') return;
    if (showAddForm) return;
    resetForm();
    const matchedId = matchClientIdByName(clients, pendingDocument.counterpartyName);
    setClientId(matchedId);
    setCurrency((pendingDocument.currency as CurrencyCode) || 'USD');
    setNotes(prefillNotes(pendingDocument, Boolean(matchedId)));
    setLineItems([
      {
        id: '1',
        description: prefillLineDescription(pendingDocument),
        quantity: 1,
        price: pendingDocument.amount ?? 0,
        taxRate: rateOr(settings.defaultTaxRate, 15),
        discountPercent: 0,
      },
    ]);
    setShowAddForm(true);
    clearPendingDocument();
  }, [pendingDocument, showAddForm, clients, settings.defaultTaxRate, clearPendingDocument]);

  useEffect(() => {
    if (!selectedInvoiceId) return;
    const match = invoices.find((inv) => inv.id === selectedInvoiceId);
    if (match) setSelectedInvoiceForPreview(match);
    clearSelectedInvoice();
  }, [selectedInvoiceId, invoices, clearSelectedInvoice]);

  const openEdit = (inv: Invoice) => {
    if (inv.status === 'paid') {
      setErrorLocal('Paid invoices cannot be edited. Create a credit note workflow manually if needed.');
      return;
    }
    setEditingId(inv.id);
    setClientId(inv.clientId);
    setInvoiceNumber(inv.invoiceNumber);
    setIssueDate(inv.issueDate);
    setDueDate(inv.dueDate);
    setCurrency((inv.currency as CurrencyCode) || 'USD');
    setNotes(inv.notes || '');
    setLineItems(
      inv.items.length
        ? inv.items
        : [{ id: '1', description: '', quantity: 1, price: 0, taxRate: rateOr(settings.defaultTaxRate, 15), discountPercent: 0 }]
    );
    setVatEnabled(inv.vatEnabled !== false);
    setRepeatInterval(inv.repeat?.active ? inv.repeat.interval : 'none');
    setDraftPrompt('');
    setDraftError('');
    setDraftSuggestions(null);
    setShowAddForm(true);
    setErrorLocal('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorLocal('');

    const draft = validateDocumentDraft({
      clientId,
      number: invoiceNumber,
      numberLabel: 'Invoice number',
      issueDate,
      endDate: dueDate,
      endLabel: 'Due date',
      items: lineItems,
    });
    if (draft.error) {
      setErrorLocal(draft.error);
      return;
    }

    const client = clients.find(c => c.id === clientId);
    if (!client) {
      setErrorLocal('That client is no longer on file.');
      return;
    }

    const duplicateNumber = invoices.some(
      (invoice) =>
        invoice.id !== editingId &&
        invoice.invoiceNumber.trim().toLowerCase() === invoiceNumber.trim().toLowerCase()
    );
    if (duplicateNumber) {
      setErrorLocal('That invoice number is already in use.');
      return;
    }

    try {
      const totals = computeDocumentTotals(draft.items, {
        vatEnabled,
        fractionDigits: minorUnits(currency),
      });
      const existing = editingId ? invoices.find((i) => i.id === editingId) : null;
      const repeat =
        repeatInterval === 'none'
          ? null
          : {
              interval: repeatInterval,
              active: true,
              nextDate:
                existing?.repeat?.interval === repeatInterval && existing.repeat.nextDate
                  ? existing.repeat.nextDate
                  : addRepeatInterval(issueDate, repeatInterval),
            };

      const invoicePayload = {
        id: editingId || 'inv_' + Date.now().toString(),
        invoiceNumber: invoiceNumber.trim(),
        clientId,
        clientName: client.name,
        clientEmail: client.email,
        issueDate,
        dueDate,
        items: draft.items,
        subtotal: totals.subtotal,
        taxAmount: totals.taxAmount,
        total: totals.total,
        currency,
        status: (existing?.status || 'draft') as Invoice['status'],
        notes,
        vatEnabled,
        repeat,
      };

      await saveInvoice(invoicePayload);
      if (!editingId) {
        await saveSettings({
          ...settings,
          nextInvoiceNumber: seriesAfterUse(
            settings.invoicePrefix || 'INV-',
            settings.nextInvoiceNumber || 1,
            invoicePayload.invoiceNumber
          ),
        });
      }
      flashSuccess(editingId ? `Invoice ${invoiceNumber} updated.` : `Invoice ${invoiceNumber} created.`);
      resetForm();
    } catch (err: any) {
      setErrorLocal(err.message || 'Invoice generation error');
    }
  };

  const duplicateInvoice = async (inv: Invoice) => {
    const copy: Omit<Invoice, 'userId' | 'createdAt' | 'updatedAt'> = {
      ...inv,
      id: 'inv_' + Date.now().toString(),
      invoiceNumber: nextFreeNumber(
        settings.invoicePrefix || 'INV-',
        settings.nextInvoiceNumber || 1,
        invoices.map((invoice) => invoice.invoiceNumber)
      ).number,
      issueDate: new Date().toISOString().split('T')[0],
      dueDate: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      status: 'draft',
      repeat: null,
      notes: inv.notes
        ? `Duplicated from ${inv.invoiceNumber}. ${inv.notes}`
        : `Duplicated from ${inv.invoiceNumber}.`,
      lastReminderAt: undefined,
    };
    await saveInvoice(copy);
    await saveSettings({
      ...settings,
      nextInvoiceNumber: seriesAfterUse(
        settings.invoicePrefix || 'INV-',
        settings.nextInvoiceNumber || 1,
        copy.invoiceNumber
      ),
    });
    flashSuccess(`Duplicated as ${copy.invoiceNumber}`);
  };

  const exportInvoicesCsv = () => {
    downloadCsv(
      `invoices-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Invoice #',
        'Client',
        'Email',
        'Issue Date',
        'Due Date',
        'Status',
        'Currency',
        'Subtotal',
        'Tax',
        'Total',
        'Paid',
        'Balance',
      ],
      invoices.map((i) => {
        const paid = payments
          .filter((p) => p.invoiceId === i.id)
          .reduce((s, p) => s + p.amount, 0);
        return [
          i.invoiceNumber,
          i.clientName,
          i.clientEmail,
          i.issueDate,
          i.dueDate,
          i.status,
          i.currency,
          i.subtotal.toFixed(2),
          i.taxAmount.toFixed(2),
          i.total.toFixed(2),
          paid.toFixed(2),
          (i.total - paid).toFixed(2),
        ];
      })
    );
    flashSuccess('Invoices exported to CSV.');
  };

  // Trigger Smart Reminder Draft
  const handleDraftAiReminder = (invoice: Invoice) => {
    setAiReminderInvoice(invoice);
    setIsAiDrafting(true);
    setErrorLocal('');
    setAiDraftSubject('');
    setAiDraftBody('');
    setEmailStatusMessage('');

    const client = clients.find((c) => c.id === invoice.clientId);
    const clientName = client?.name || invoice.clientName;

    try {
      const draft = generatePaymentReminder({
        invoice,
        clientName,
        businessName: settings.businessName,
        businessEmail: settings.businessEmail,
        template: settings.overdueAlertTemplate,
      });
      setAiDraftSubject(draft.subject);
      setAiDraftBody(draft.body);
    } finally {
      setIsAiDrafting(false);
    }
  };

  // Real EmailJS send (or mailto fallback)
  const handleSendEmail = async () => {
    if (!aiReminderInvoice || !aiDraftSubject || !aiDraftBody) return;
    setIsSendingEmail(true);
    setErrorLocal('');
    setEmailStatusMessage('');

    try {
      const result = await sendBusinessEmail(
        {
          to: aiReminderInvoice.clientEmail,
          toName: aiReminderInvoice.clientName,
          subject: aiDraftSubject,
          body: aiDraftBody,
          fromName: settings.businessName,
          fromEmail: settings.businessEmail,
          replyTo: settings.businessEmail,
        },
        settings
      );

      if (result.success) {
        setEmailStatusMessage(result.message);
        if (aiReminderInvoice.status === 'draft') {
          await updateInvoiceStatus(aiReminderInvoice.id, 'sent');
        }
      } else {
        setErrorLocal(result.message || 'Dispatch failed.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to send email.';
      setErrorLocal(msg);
    } finally {
      setIsSendingEmail(false);
    }
  };

  // Save payments registry
  const handleAddPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaymentError('');
    if (!activePaymentInvoice) return;

    const alreadyPaid = sumPaymentsForInvoice(payments, activePaymentInvoice.id);
    const remaining = roundMoney(activePaymentInvoice.total - alreadyPaid);
    const problem = validatePaymentAmount(payAmount, remaining);
    if (problem) {
      setPaymentError(problem);
      return;
    }

    try {
      await recordPayment({
        id: "pay_" + Date.now().toString(),
        invoiceId: activePaymentInvoice.id,
        invoiceNumber: activePaymentInvoice.invoiceNumber,
        clientId: activePaymentInvoice.clientId,
        clientName: activePaymentInvoice.clientName,
        amount: payAmount,
        paymentDate: new Date().toISOString().split('T')[0],
        paymentMethod: payMethod,
        reference: payRef
      });

      // Clear
      setActivePaymentInvoice(null);
      setPayAmount(0);
      setPayRef('');
      setPaymentError('');
      flashSuccess(`Payment recorded on ${activePaymentInvoice.invoiceNumber}.`);
    } catch (err: any) {
      setPaymentError(err.message || "Recording payment failed");
    }
  };

  return (
    <div className="flex flex-col gap-6 min-w-0">

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="page-intro">
          <span className="badge bg-blue-50 text-blue-700 border border-blue-100 mb-2">
            Billing
          </span>
          <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">Invoices</h2>
          <p className="text-sm text-slate-500 mt-1 max-w-xl">
            Create bills, collect payments, chase overdue balances, export reports.
          </p>
        </div>

        <div className="page-toolbar flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setShowReminders(true)}
            className="btn-secondary"
          >
            <Bell className="w-3.5 h-3.5" />
            Send reminders
          </button>
          <button
            type="button"
            onClick={exportInvoicesCsv}
            disabled={invoices.length === 0}
            className="btn-secondary disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            onClick={() => (showAddForm ? resetForm() : openCreate())}
            className={`${showAddForm ? 'btn-secondary !text-rose-600 !border-rose-200' : 'btn-primary'} max-[720px]:basis-full`}
          >
            {showAddForm ? (
              <>
                <X className="w-4 h-4" />
                Close
              </>
            ) : (
              <>
                <Plus className="w-4 h-4" />
                New invoice
              </>
            )}
          </button>
        </div>
      </div>

      {successLocal && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-lg p-3 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {successLocal}
        </div>
      )}

      {showAddForm && (
        <form onSubmit={handleSubmit} className="composer-form bg-white border border-slate-200 rounded-xl p-4 sm:p-6 shadow-sm flex flex-col gap-4 max-w-4xl min-w-0">
          <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-2">
            {editingId ? 'Edit Invoice' : 'Configure Client Invoice Details'}
          </h3>

          {errorLocal && (
            <div className="bg-red-50 border border-red-200 text-red-600 rounded p-3 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4" />
              <span>{errorLocal}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-mono font-medium text-slate-500 uppercase">Invoice Number *</label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="border border-slate-200 bg-slate-50 hover:bg-white focus:bg-white rounded-lg p-2 text-xs outline-none focus:border-blue-500 font-mono"
                required
              />
            </div>

            <div className="flex flex-col gap-1 sm:col-span-2">
              <label className="text-xs font-mono font-medium text-slate-500 uppercase">Select Client Profile *</label>
              <select
                value={clientId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setClientId(nextId);
                  const picked = clients.find((client) => client.id === nextId);
                  if (picked && typeof picked.paymentTermsDays === 'number') {
                    setDueDate(dueDateFromTerms(issueDate, picked.paymentTermsDays));
                  }
                  if (picked?.currency) setCurrency(picked.currency);
                }}
                className="border border-slate-200 bg-slate-50 hover:bg-white focus:bg-white rounded-lg p-2 text-xs outline-none focus:border-blue-500 bg-white"
                required
              >
                <option value="">-- Choose Client --</option>
                {clients.map(c => (
                  <option key={c.id} value={c.id}>{c.name} {c.company ? `(${c.company})` : ''}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <CurrencyPicker label="Billing currency" value={currency} onChange={(code) => setCurrency(code)} />
              <RateHint code={currency} />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-mono font-medium text-slate-500 uppercase">Issue Date</label>
              <input
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="border border-slate-200 bg-slate-50 hover:bg-white focus:bg-white rounded-lg p-2 text-xs outline-none focus:border-blue-500 font-mono"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-mono font-medium text-slate-500 uppercase">Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="border border-slate-200 bg-slate-50 hover:bg-white focus:bg-white rounded-lg p-2 text-xs outline-none focus:border-blue-500 font-mono"
              />
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl p-4 bg-white flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider font-mono">
                Suggest lines
              </h4>
              <button
                type="button"
                onClick={() => void requestSuggestedLines()}
                disabled={draftBusy}
                className="min-h-11 text-xs bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 font-bold flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {draftBusy ? 'Suggesting…' : 'Suggest lines'}
              </button>
            </div>
            <textarea
              value={draftPrompt}
              onChange={(event) => setDraftPrompt(event.target.value)}
              rows={2}
              placeholder="Describe the work, for example: two days of on-site installation and a call-out fee."
              className="border border-slate-200 bg-slate-50 hover:bg-white focus:bg-white rounded-lg p-2 text-xs outline-none focus:border-blue-500 resize-none"
            />
            {draftError && (
              <p className="text-[11px] text-red-600" role="alert">
                {draftError}
              </p>
            )}
            {draftSuggestions && (
              <div className="border border-indigo-100 bg-indigo-50/40 rounded-lg p-3 flex flex-col gap-2">
                <p className="text-[11px] font-semibold text-slate-600">
                  Review these lines, then add them to the invoice.
                </p>
                <ul className="flex flex-col gap-1">
                  {draftSuggestions.map((item, index) => (
                    <li key={`${item.description}-${index}`} className="text-xs text-slate-700 font-mono">
                      {item.description} · qty {item.quantity} · {currency} {item.price.toFixed(2)} · VAT {item.taxRate}%
                    </li>
                  ))}
                </ul>
                <div className="flex gap-2">
                  <button type="button" onClick={addSuggestedLines} className="btn-primary !py-1.5">
                    Add these lines
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftSuggestions(null)}
                    className="btn-secondary !py-1.5"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Lines subform */}
          <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 mt-2 flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider font-mono">Lines</h4>
              <button
                type="button"
                onClick={addLine}
                className="min-h-11 text-xs bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 font-bold flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer shadow-sm active:scale-95"
              >
                <Plus className="w-3.5 h-3.5" />
                Add a line
              </button>
            </div>

            {lineItems.map((line, idx) => (
              <div key={line.id} className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end min-w-0">
                <div className="col-span-2 sm:col-span-3 flex flex-col gap-1 min-w-0">
                  <span className="text-[10px] font-semibold text-slate-400 font-mono uppercase">Add registered catalog item</span>
                  <select
                    onChange={(e) => handleItemSelect(idx, e.target.value)}
                    className="border border-slate-200 bg-white rounded-lg p-1.5 text-xs outline-none cursor-pointer"
                    defaultValue=""
                  >
                    <option value="">-- Choose Catalog Preset --</option>
                    {inventory.map(i => {
                      const prefix = i.type === 'service' ? '💼 [Service]' : i.type === 'item' ? '🔧 [Item]' : '📦 [Product]';
                      return (
                        <option key={i.id} value={i.id}>
                          {prefix} {i.name} ({i.currency} {i.price})
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="col-span-2 sm:col-span-3 flex flex-col gap-1 min-w-0">
                  <span className="text-[10px] font-semibold text-slate-400 font-mono uppercase">Service/Product Description *</span>
                  <input
                    type="text"
                    value={line.description}
                    onChange={(e) => handleLineValueChange(idx, 'description', e.target.value)}
                    placeholder="E.g. Full Cloud Setup Services"
                    className="border border-slate-200 bg-white rounded-lg p-1.5 text-xs outline-none focus:border-blue-500"
                    required
                  />
                </div>

                <div className="col-span-1 sm:col-span-1 flex flex-col gap-1 min-w-0">
                  <span className="text-[10px] font-semibold text-slate-400 font-mono uppercase">Qty *</span>
                  <input
                    type="number"
                    value={line.quantity}
                    onChange={(e) => handleLineValueChange(idx, 'quantity', e.target.value === '' ? 0 : parseFloat(e.target.value) || 0)}
                    className="border border-slate-200 bg-white rounded-lg p-1.5 text-xs outline-none font-mono text-center focus:border-blue-500"
                    required
                  />
                </div>

                <div className="col-span-1 sm:col-span-2 flex flex-col gap-1 min-w-0">
                  <span className="text-[10px] font-semibold text-slate-400 font-mono uppercase">Price ({currency}) *</span>
                  <input
                    type="number"
                    value={line.price || ''}
                    onChange={(e) => handleLineValueChange(idx, 'price', parseFloat(e.target.value) || 0)}
                    placeholder="100.00"
                    className="border border-slate-200 bg-white rounded-lg p-1.5 text-xs outline-none font-mono text-right focus:border-blue-500"
                    required
                  />
                </div>

                <div className="col-span-1 sm:col-span-1 flex flex-col gap-1 min-w-0">
                  <span className="text-[10px] font-semibold text-slate-400 font-mono uppercase">Disc %</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={line.discountPercent || ''}
                    onChange={(e) => handleLineValueChange(idx, 'discountPercent', e.target.value === '' ? 0 : parseFloat(e.target.value) || 0)}
                    className="border border-slate-200 bg-white rounded-lg p-1.5 text-xs outline-none font-mono text-center focus:border-blue-500"
                  />
                </div>

                <div className="col-span-1 sm:col-span-1 flex flex-col gap-1 min-w-0">
                  <span className="text-[10px] font-semibold text-slate-400 font-mono uppercase">VAT %</span>
                  <input
                    type="number"
                    value={line.taxRate}
                    disabled={!vatEnabled}
                    onChange={(e) => handleLineValueChange(idx, 'taxRate', parseFloat(e.target.value) || 0)}
                    className="border border-slate-200 bg-white rounded-lg p-1.5 text-xs outline-none font-mono text-center focus:border-blue-500 disabled:opacity-40"
                  />
                </div>

                <div className="col-span-2 sm:col-span-1 flex sm:justify-center sm:pb-2">
                  <button
                    type="button"
                    onClick={() => removeLine(idx)}
                    disabled={lineItems.length === 1}
                    className="min-h-11 px-3 text-xs text-red-500 hover:text-red-700 disabled:opacity-30 cursor-pointer"
                  >
                    Delete row
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end gap-4">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              <input
                type="checkbox"
                checked={vatEnabled}
                onChange={(e) => setVatEnabled(e.target.checked)}
                className="accent-blue-600"
              />
              Charge VAT on this invoice
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
              Repeat
              <select
                value={repeatInterval}
                onChange={(e) => setRepeatInterval(e.target.value as 'none' | RepeatInterval)}
                className="border border-slate-200 bg-white rounded-lg p-2 text-xs font-medium"
              >
                <option value="none">Do not repeat</option>
                <option value="weekly">Every week</option>
                <option value="monthly">Every month</option>
              </select>
            </label>
            <div className="sm:ml-auto text-xs text-slate-600 font-mono text-right">
              {(() => {
                const preview = computeDocumentTotals(lineItems, {
                  vatEnabled,
                  fractionDigits: minorUnits(currency),
                });
                return (
                  <>
                    <div>{preview.discountAmount > 0 ? 'After discount' : 'Subtotal'} {currency} {preview.subtotal.toFixed(2)}</div>
                    {preview.discountAmount > 0 && (
                      <div>Discount {currency} {preview.discountAmount.toFixed(2)}</div>
                    )}
                    <div>VAT {currency} {preview.taxAmount.toFixed(2)}</div>
                    <div className="font-bold text-slate-900">Total {currency} {preview.total.toFixed(2)}</div>
                  </>
                );
              })()}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-mono font-medium text-slate-500 uppercase">Billing Terms, Payment Details or Custom Notes</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Full payment due in 15 business days. Please wire transfers strictly to routing check number."
              rows={2}
              className="border border-slate-200 bg-slate-50 hover:bg-white focus:bg-white rounded p-2 text-xs outline-none focus:border-blue-500 transition-all resize-none font-sans"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2.5 mt-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={resetForm}
              className="min-h-11 px-4 py-2 hover:bg-slate-100 rounded-lg text-xs font-bold text-slate-500 transition-all cursor-pointer border border-transparent hover:border-slate-200 flex items-center gap-1.5"
            >
              <X className="w-3.5 h-3.5" />
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-11 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-sm shadow-indigo-100"
            >
              <Check className="w-3.5 h-3.5" />
              {editingId ? 'Save Invoice Changes' : 'Issue & Register Invoice'}
            </button>
          </div>
        </form>
      )}

      {/* Filter and search group rows */}
      <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 sm:justify-between sm:items-center bg-white border border-slate-200 p-4 rounded-xl shadow-sm min-w-0">
        <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-slate-400 focus-within:border-blue-500 w-full sm:max-w-md transition-all">
          <Search className="w-4 h-4" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search number or customer"
            className="text-xs w-full bg-transparent outline-none text-slate-700 font-sans"
          />
        </div>

        {/* Filter status buttons */}
        <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg w-full sm:w-auto">
          {(['all', 'draft', 'sent', 'paid', 'overdue'] as const).map((stat) => (
            <button
              key={stat}
              onClick={() => setFilterStatus(stat)}
              className={`min-h-11 py-1 px-3 text-[10px] rounded-md uppercase font-bold transition-all cursor-pointer ${
                filterStatus === stat ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {stat}
            </button>
          ))}
        </div>
      </div>

      {/* Directory of Invoices */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredInvoices.map((i) => {
          const totalPaid = sumPaymentsForInvoice(payments, i.id);
          const outstandingBal = roundMoney(i.total - totalPaid);
          const isOverdue = new Date(i.dueDate) < new Date() && i.status !== 'paid';
          const remindedLabel = reminderAgeLabel(i.lastReminderAt, new Date());

          return (
            <div key={i.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between shadow-sm hover:shadow-md transition-all duration-200">
              <div>
                <div className="flex flex-wrap justify-between items-start gap-2 border-b border-slate-100 pb-3 mb-3">
                  <div>
                    <span className="font-mono text-xs text-blue-700 font-bold bg-blue-50 px-2 py-1 rounded-md leading-none">
                      {i.invoiceNumber}
                    </span>
                    <p className="text-[10px] text-slate-400 font-mono mt-1">ISSUED: {i.issueDate}</p>
                  </div>

                  <div className="flex gap-1.5 items-center">
                    <span className={`text-[9px] font-bold uppercase p-1 px-2 rounded-full font-mono border ${
                      i.status === 'paid' ? 'bg-emerald-50 border-emerald-100 text-emerald-700' :
                      isOverdue || i.status === 'overdue' ? 'bg-red-50 border-red-100 text-red-600' :
                      totalPaid > 0 && outstandingBal > 0 ? 'bg-amber-50 border-amber-100 text-amber-700' :
                      i.status === 'sent' ? 'bg-blue-50 border-blue-100 text-blue-600' :
                      'bg-slate-50 border-slate-200 text-slate-500'
                    }`}>
                      {i.status === 'paid'
                        ? 'Paid'
                        : totalPaid > 0 && outstandingBal > 0
                          ? 'Partial'
                          : isOverdue
                            ? 'Overdue'
                            : i.status}
                    </span>

                    <button
                      onClick={() => duplicateInvoice(i)}
                      className="min-h-11 min-w-11 grid place-items-center rounded text-slate-300 hover:text-blue-600 hover:bg-blue-50 cursor-pointer"
                      title="Duplicate Invoice"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {i.status !== 'paid' && (
                      <button
                        onClick={() => openEdit(i)}
                        className="min-h-11 min-w-11 grid place-items-center rounded text-slate-300 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                        title="Edit Invoice"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      onClick={() => setPendingDelete({ id: i.id, number: i.invoiceNumber })}
                      className="min-h-11 min-w-11 grid place-items-center rounded text-slate-300 hover:text-red-500 hover:bg-red-50 cursor-pointer"
                      title="Delete Invoice"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mb-4">
                  <p className="text-[10px] text-slate-400 uppercase font-mono tracking-wider">CLIENT ACCOUNT</p>
                  <h4 className="font-bold text-sm text-slate-800 leading-tight">{i.clientName}</h4>
                  <p className="text-xs text-slate-500 truncate mt-0.5">{i.clientEmail}</p>
                  <p className="text-[10px] text-slate-400 font-mono mt-1">DUE DATE: <strong className="text-slate-600">{i.dueDate}</strong></p>
                  {remindedLabel && (
                    <p className="text-[10px] font-bold text-amber-700 mt-1">{remindedLabel}</p>
                  )}
                  {i.repeat?.active && (
                    <p className="text-[10px] font-bold text-indigo-600 mt-1">Repeats {i.repeat.interval}</p>
                  )}
                </div>

                {/* Amount detail list */}
                <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 border border-slate-200 rounded-lg p-2.5 mb-4 font-sans">
                  <div>
                    <span className="text-[9px] uppercase text-slate-400 font-semibold font-mono tracking-wider">Invoiced</span>
                    <p className="font-mono text-xs font-bold text-slate-700">{i.currency} {i.total.toFixed(2)}</p>
                  </div>
                  <div>
                    <span className="text-[9px] uppercase text-slate-400 font-semibold font-mono tracking-wider">Paid</span>
                    <p className="font-mono text-xs font-bold text-emerald-600">{i.currency} {totalPaid.toFixed(2)}</p>
                  </div>
                  <div>
                    <span className="text-[9px] uppercase text-slate-400 font-semibold font-mono tracking-wider">Balance</span>
                    <p className={`font-mono text-xs font-bold ${outstandingBal > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                      {i.currency} {outstandingBal.toFixed(2)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Invoices Action buttons */}
              <div className="flex flex-col gap-2 border-t border-slate-100 pt-4 mt-auto">
                {/* Status pipeline */}
                {i.status !== 'paid' && (
                  <div className="flex gap-2">
                    {i.status === 'draft' && (
                      <button
                        onClick={() => updateInvoiceStatus(i.id, 'sent')}
                        className="min-h-11 flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold py-1.5 px-3 rounded-lg text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Mark as Sent
                      </button>
                    )}
                    {(i.status === 'sent' || i.status === 'overdue' || i.status === 'draft') && (
                      <button
                        onClick={() => updateInvoiceStatus(i.id, 'paid')}
                        className="min-h-11 flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-1.5 px-3 rounded-lg text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Mark as Paid
                      </button>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 min-[480px]:grid-cols-3 gap-2">
                  <button
                    onClick={() => setSelectedInvoiceForPreview(i)}
                    className="min-h-11 flex-1 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold py-2 px-3 rounded-lg text-xs flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Preview & Print
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void import('../utils/pdf-text').then(({ downloadSalesPdf }) =>
                        downloadSalesPdf({
                        kind: 'invoice',
                        number: i.invoiceNumber,
                        status: i.status,
                        vatEnabled: i.vatEnabled,
                        businessName: settings.businessName,
                        businessLines: [settings.businessAddress, settings.businessEmail, settings.businessPhone].filter(Boolean),
                        clientName: i.clientName,
                        clientLines: [i.clientEmail],
                        issueDate: i.issueDate,
                        secondLabel: 'Due',
                        secondDate: i.dueDate,
                        currency: i.currency,
                        lines: i.items.map((item) => {
                          const amounts = lineAmounts(item, i.vatEnabled !== false, minorUnits(i.currency));
                          return {
                            description: item.description,
                            quantity: item.quantity,
                            price: `${i.currency} ${item.price.toFixed(2)}`,
                            tax: i.vatEnabled === false ? '-' : `${item.taxRate || 0}%`,
                            total: `${i.currency} ${amounts.total.toFixed(2)}`,
                          };
                        }),
                        totals: [
                          { label: 'Subtotal', value: `${i.currency} ${i.subtotal.toFixed(2)}` },
                          { label: 'VAT', value: `${i.currency} ${i.taxAmount.toFixed(2)}` },
                          { label: 'Total', value: `${i.currency} ${i.total.toFixed(2)}` },
                          { label: 'Balance', value: `${i.currency} ${outstandingBal.toFixed(2)}` },
                        ],
                        notes: i.notes,
                        paymentInstructions: settings.paymentInstructions,
                        paymentLink:
                          i.status !== 'paid' && outstandingBal > 0
                            ? buildPaymentLink(settings.paymentLinkTemplate, {
                                amount: outstandingBal,
                                currency: i.currency,
                                invoiceNumber: i.invoiceNumber,
                                clientEmail: i.clientEmail,
                                clientName: i.clientName,
                              })
                            : null,
                        })
                      )
                    }
                    className="min-h-11 flex-1 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-bold py-2 px-3 rounded-lg text-xs cursor-pointer"
                  >
                    Download PDF
                  </button>

                  {outstandingBal > 0 && (
                    <button
                      onClick={() => {
                        setActivePaymentInvoice(i);
                        setPayAmount(outstandingBal);
                      }}
                      className="min-h-11 flex-1 bg-[#16a477] hover:bg-[#0e805d] text-[#ffffff] font-bold py-2 px-3 rounded-lg text-xs flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      Record payment
                    </button>
                  )}
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const paymentLink =
                        i.status !== 'paid' && outstandingBal > 0
                          ? buildPaymentLink(settings.paymentLinkTemplate, {
                              amount: outstandingBal,
                              currency: i.currency,
                              invoiceNumber: i.invoiceNumber,
                              clientEmail: i.clientEmail,
                              clientName: i.clientName,
                            })
                          : null;
                      const text = buildShareSummary({
                        kind: 'Invoice',
                        number: i.invoiceNumber,
                        businessName: settings.businessName,
                        clientName: i.clientName,
                        currency: i.currency,
                        total: outstandingBal > 0 ? outstandingBal : i.total,
                        dateLabel: 'Due',
                        dateValue: i.dueDate,
                        paymentInstructions: settings.paymentInstructions,
                        paymentLink,
                      });
                      void navigator.clipboard.writeText(text).then(
                        () => flashSuccess('Invoice summary copied. Paste it into an email or message.'),
                        () => setErrorLocal('Could not copy the summary.')
                      );
                    }}
                    className="min-h-11 flex-1 bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 font-bold py-1.5 px-3 rounded-lg text-[11px] cursor-pointer"
                  >
                    Copy summary
                  </button>
                  {totalPaid > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const latest = payments.find((payment) => payment.invoiceId === i.id);
                        const text = buildReceiptText({
                          businessName: settings.businessName,
                          invoiceNumber: i.invoiceNumber,
                          clientName: i.clientName,
                          currency: i.currency,
                          amount: latest?.amount || totalPaid,
                          paymentDate: latest?.paymentDate || i.issueDate,
                          paymentMethod: latest?.paymentMethod || 'Payment',
                          reference: latest?.reference,
                          invoiceTotal: i.total,
                          paidToDate: totalPaid,
                        });
                        void navigator.clipboard.writeText(text).then(
                          () => flashSuccess('Receipt copied.'),
                          () => setErrorLocal('Could not copy the receipt.')
                        );
                      }}
                      className="min-h-11 flex-1 bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 font-bold py-1.5 px-3 rounded-lg text-[11px] cursor-pointer"
                    >
                      Copy receipt
                    </button>
                  )}
                </div>

                {outstandingBal > 0 && (
                  <button
                    onClick={() => handleDraftAiReminder(i)}
                    className="min-h-11 w-full bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 font-bold py-1.5 px-3 rounded-lg text-[11px] flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-blue-500" />
                    Draft AI Email Reminder
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {filteredInvoices.length === 0 && (
          <div className="col-span-full border-2 border-dashed border-zinc-200 rounded-lg p-12 text-center flex flex-col items-center justify-center gap-2 bg-zinc-50/50">
            <FileText className="w-8 h-8 text-zinc-300" />
            <h5 className="font-bold text-zinc-700">No invoices yet</h5>
            <p className="text-sm leading-normal max-w-sm text-zinc-500">When you finish a job, create an invoice. Add the customer first if they are not in the list.</p>
            <button type="button" onClick={openCreate} className="btn-primary mt-2">
              New invoice
            </button>
          </div>
        )}
      </div>

      {showReminders && <ReminderPanel onClose={() => setShowReminders(false)} />}

      {/* 1. Record Payment Popup Dialog Modal */}
      {activePaymentInvoice && (
        <div className="safe-overlay fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center">
          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 w-full max-w-sm max-h-full overflow-y-auto shadow-2xl flex flex-col gap-4">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="font-bold text-base text-slate-900">Record Credit Transaction</h3>
                <p className="text-xs text-slate-500 mt-0.5 font-sans">Recording funds received toward Invoice {activePaymentInvoice.invoiceNumber}</p>
              </div>
              <button onClick={() => setActivePaymentInvoice(null)} className="min-h-11 min-w-11 grid place-items-center text-slate-400 hover:text-slate-600 font-bold cursor-pointer shrink-0" aria-label="Close">
                ✕
              </button>
            </div>

            <form onSubmit={handleAddPaymentSubmit} className="flex flex-col gap-3">
              <p className="text-xs text-slate-500">
                Remaining balance:{' '}
                <strong className="text-slate-800 font-mono">
                  {roundMoney(
                    activePaymentInvoice.total -
                      sumPaymentsForInvoice(payments, activePaymentInvoice.id)
                  ).toFixed(2)}{' '}
                  {activePaymentInvoice.currency}
                </strong>
              </p>
              {paymentError && (
                <div className="bg-red-50 border border-red-200 text-red-600 rounded p-3 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{paymentError}</span>
                </div>
              )}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-mono font-medium text-slate-500">Amount Received ({activePaymentInvoice.currency}) *</label>
                <input
                  type="number"
                  step="0.01"
                  value={payAmount || ''}
                  onChange={(e) => setPayAmount(parseFloat(e.target.value) || 0)}
                  className="border border-slate-200 bg-slate-50 focus:bg-white rounded-lg p-2.5 text-xs outline-none focus:border-blue-500 font-mono"
                  required
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-slate-600">How they paid</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="border border-slate-200 bg-slate-50 rounded-lg p-2 text-xs"
                >
                  {PAYMENT_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {method}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-mono font-medium text-slate-500">Transaction Reference Code / Memo</label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="TXN-9012384"
                  className="border border-slate-200 bg-slate-50 focus:bg-white rounded-lg p-2.5 text-xs font-mono"
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2 mt-4 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setActivePaymentInvoice(null)}
                  className="min-h-11 px-4 py-2 border border-slate-200 rounded-lg text-xs text-slate-500 hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="min-h-11 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                >
                  Apply Funds
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. Smart Overdue Email Reminder Assistant Drawer */}
      {aiReminderInvoice && (
        <div className="safe-overlay fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center font-sans">
          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 w-full max-w-2xl max-h-full overflow-y-auto shadow-2xl flex flex-col gap-4">
            <div className="flex justify-between items-start border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <RefreshCw className="w-5 h-5 text-blue-600 animate-pulse" />
                <div>
                  <h3 className="font-bold text-base text-slate-900">Smart Overdue Mailer</h3>
                  <p className="text-xs text-slate-500">Overdue Reminders dynamically customized based on invoice specifics.</p>
                </div>
              </div>
              <button onClick={() => setAiReminderInvoice(null)} className="min-h-11 min-w-11 grid place-items-center text-slate-400 hover:text-slate-700 font-bold cursor-pointer shrink-0" aria-label="Close">
                ✕
              </button>
            </div>

            {/* Error alerts */}
            {errorLocal && (
              <div className="bg-red-50 border border-red-200 text-red-600 rounded p-3 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                <span>{errorLocal}</span>
              </div>
            )}

            {/* Success emails */}
            {emailStatusMessage && (
              <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 rounded p-3 text-xs">
                {emailStatusMessage}
              </div>
            )}

            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <span className="text-xs text-slate-400 font-mono">Dispatched Destination:</span>
                <p className="text-xs font-bold text-slate-700">{aiReminderInvoice.clientEmail}</p>
              </div>

              {isAiDrafting ? (
                <div className="flex flex-col items-center justify-center py-12 gap-2 text-slate-500 text-xs font-mono">
                  <RefreshCw className="w-6 h-6 text-blue-500 animate-spin" />
                  <span>Analyzing overdue balances, compiling tax allocations, and drafting professional copy...</span>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-bold text-slate-500 font-mono">Mail Subject Line:</label>
                    <input
                      type="text"
                      value={aiDraftSubject}
                      onChange={(e) => setAiDraftSubject(e.target.value)}
                      className="border border-slate-200 rounded-lg p-2 text-xs font-bold outline-none font-sans focus:border-blue-500 hover:border-slate-300"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-bold text-slate-500 font-mono">Mail Body Copy:</label>
                    <textarea
                      value={aiDraftBody}
                      onChange={(e) => setAiDraftBody(e.target.value)}
                      rows={10}
                      className="border border-slate-200 rounded-lg p-2.5 text-xs outline-none font-mono leading-relaxed whitespace-pre focus:border-blue-500 hover:border-slate-300"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-between items-center border-t border-slate-100 pt-4 mt-4 gap-3 flex-wrap">
              <div className="text-[10px] text-slate-400 font-mono max-w-[220px] leading-relaxed">
                {isEmailConfigured(settings)
                  ? 'EmailJS configured — one-click send'
                  : 'No EmailJS keys — opens your mail app (configure in Settings)'}
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => setAiReminderInvoice(null)}
                  className="min-h-11 px-4 py-2 border border-slate-200 rounded-lg text-xs font-medium text-slate-500 hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>
                <button
                  onClick={handleSendEmail}
                  disabled={isAiDrafting || isSendingEmail || !aiDraftSubject}
                  className="min-h-11 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-30 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  {isSendingEmail ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  {isSendingEmail
                    ? 'Sending…'
                    : isEmailConfigured(settings)
                      ? 'Send Email'
                      : 'Open in Mail App'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* RENDER SHEET WRAPPER COMPONENT TEMPLATES FOR PRINTOUT */}
      {selectedInvoiceForPreview && (
        <DocumentTemplates
          document={selectedInvoiceForPreview}
          type="invoice"
          onClose={() => setSelectedInvoiceForPreview(null)}
          businessProfile={settings}
        />
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete invoice"
        message={`Delete invoice ${pendingDelete?.number || ''}? Any stocked product quantities from this invoice will be returned to your catalogue.`}
        confirmLabel="Delete"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) void removeInvoice(pendingDelete.id);
          setPendingDelete(null);
        }}
      />

    </div>
  );
};
