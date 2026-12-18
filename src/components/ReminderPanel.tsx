import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Mail, MessageSquare, X } from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import { formatMoney } from '../utils/currencies';
import { sendBusinessEmail } from '../utils/email-service';
import {
  buildPaymentLink,
  daysBetweenDates,
  isOverdueBalance,
  localDateString,
  outstandingBalance,
  reminderAgeLabel,
  reminderOnCooldown,
  renderReminderTemplate,
  sumPaymentsForInvoice,
} from '../utils/billing';

type Channel = 'whatsapp' | 'email';

interface RowStatus {
  state: 'idle' | 'sending' | 'sent' | 'failed';
  message?: string;
}

export const ReminderPanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { invoices, payments, clients, settings, recordInvoiceReminder } = useBusiness();
  const [includeRecent, setIncludeRecent] = useState(false);
  const [sending, setSending] = useState(false);
  const [channels, setChannels] = useState<Record<string, Channel>>({});
  const [statuses, setStatuses] = useState<Record<string, RowStatus>>({});
  const now = useMemo(() => new Date(), []);
  const today = localDateString(now);

  const rows = useMemo(() => {
    return invoices
      .flatMap((invoice) => {
        const paid = sumPaymentsForInvoice(payments, invoice.id);
        const balance = outstandingBalance(invoice.total, paid, invoice.currency);
        if (
          !isOverdueBalance({
            status: invoice.status,
            dueDate: invoice.dueDate,
            balance,
            today,
          })
        ) {
          return [];
        }
        const client = clients.find((item) => item.id === invoice.clientId);
        const phone = (client?.phone || '').trim();
        const paymentLink = buildPaymentLink(settings.paymentLinkTemplate, {
          amount: balance,
          currency: invoice.currency,
          invoiceNumber: invoice.invoiceNumber,
          clientEmail: invoice.clientEmail,
          clientName: invoice.clientName,
        });
        const daysOverdue = daysBetweenDates(invoice.dueDate, today);
        return [
          {
            invoice,
            balance,
            phone,
            daysOverdue,
            recent: reminderOnCooldown(invoice.lastReminderAt, now),
            reminded: reminderAgeLabel(invoice.lastReminderAt, now),
            message: renderReminderTemplate({
              template: settings.overdueAlertTemplate,
              clientName: invoice.clientName,
              invoiceNumber: invoice.invoiceNumber,
              balance,
              currency: invoice.currency,
              dueDate: invoice.dueDate,
              daysOverdue,
              paymentLink,
              businessName: settings.businessName,
            }),
          },
        ];
      })
      .sort((a, b) => a.invoice.dueDate.localeCompare(b.invoice.dueDate));
  }, [invoices, payments, clients, settings, today, now]);

  const channelFor = (id: string, phone: string): Channel => channels[id] || (phone ? 'whatsapp' : 'email');

  const blocked = (recent: boolean) => recent && !includeRecent;

  const setStatus = (id: string, status: RowStatus) => {
    setStatuses((prev) => ({ ...prev, [id]: status }));
  };

  const openWhatsApp = (row: (typeof rows)[number]) => {
    if (blocked(row.recent) || sending) return;
    const phone = row.phone.replace(/[^\d+]/g, '');
    if (!phone) {
      setStatus(row.invoice.id, { state: 'failed', message: 'This client has no phone number.' });
      return;
    }
    // Do not pass noopener here. Browsers return null from window.open when
    // that feature is set, which looks the same as a blocked popup.
    const opened = window.open(
      `https://wa.me/${phone}?text=${encodeURIComponent(row.message)}`,
      '_blank'
    );
    if (!opened) {
      setStatus(row.invoice.id, {
        state: 'failed',
        message: 'The browser blocked the WhatsApp window. Allow popups and try this row again.',
      });
      return;
    }
    const remindedAt = new Date().toISOString();
    void recordInvoiceReminder(row.invoice.id, remindedAt);
    setStatus(row.invoice.id, { state: 'sent', message: 'WhatsApp opened.' });
  };

  const sendEmails = async () => {
    const targets = rows.filter(
      (row) => channelFor(row.invoice.id, row.phone) === 'email' && !blocked(row.recent)
    );
    if (targets.length === 0 || sending) return;
    setSending(true);
    try {
      for (const row of targets) {
        setStatus(row.invoice.id, { state: 'sending', message: 'Sending…' });
        if (!row.invoice.clientEmail.trim()) {
          setStatus(row.invoice.id, { state: 'failed', message: 'This invoice has no client email.' });
          continue;
        }
        const result = await sendBusinessEmail(
          {
            to: row.invoice.clientEmail,
            toName: row.invoice.clientName,
            subject: `Payment reminder: Invoice ${row.invoice.invoiceNumber}`,
            body: row.message,
            fromName: settings.businessName,
            fromEmail: settings.businessEmail,
            replyTo: settings.businessEmail,
          },
          settings
        );
        if (result.success) {
          await recordInvoiceReminder(row.invoice.id);
          setStatus(row.invoice.id, { state: 'sent', message: result.message });
        } else {
          setStatus(row.invoice.id, {
            state: 'failed',
            message: result.message || 'Could not send the reminder.',
          });
        }
      }
    } finally {
      setSending(false);
    }
  };

  const emailCount = rows.filter(
    (row) => channelFor(row.invoice.id, row.phone) === 'email' && !blocked(row.recent)
  ).length;

  return createPortal(
    <div className="safe-overlay fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center">
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto flex flex-col">
        <div className="flex items-start justify-between gap-4 p-5 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Send reminders</h3>
            <p className="text-xs text-slate-500 mt-1">
              Overdue invoices with a balance. WhatsApp opens one chat at a time. Email sends one
              after another.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 min-w-11 grid place-items-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
            aria-label="Close reminders"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex flex-col gap-3">
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={includeRecent}
              onChange={(event) => setIncludeRecent(event.target.checked)}
              className="accent-blue-600"
            />
            Include invoices reminded in the last 3 days
          </label>

          {rows.length === 0 && (
            <p className="text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg p-6 text-center">
              No overdue invoices with a balance.
            </p>
          )}

          {rows.map((row) => {
            const channel = channelFor(row.invoice.id, row.phone);
            const status = statuses[row.invoice.id];
            const held = blocked(row.recent);
            return (
              <div
                key={row.invoice.id}
                className="border border-slate-200 rounded-lg p-3 flex flex-col gap-2"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-slate-800">{row.invoice.clientName}</p>
                    <p className="text-[11px] font-mono text-slate-500">{row.invoice.invoiceNumber}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-mono font-bold text-amber-700">
                      {formatMoney(row.balance, row.invoice.currency)}
                    </p>
                    <p className="text-[11px] text-red-600">
                      {row.daysOverdue === 1 ? '1 day overdue' : `${row.daysOverdue} days overdue`}
                    </p>
                  </div>
                </div>

                {row.reminded && (
                  <p className="text-[11px] font-semibold text-amber-700">{row.reminded}</p>
                )}
                {held && (
                  <p className="text-[11px] text-slate-500">
                    Skipped. Turn on the option above to remind this invoice again.
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex bg-slate-100 p-0.5 rounded-lg" role="group" aria-label="Reminder channel">
                    <button
                      type="button"
                      onClick={() =>
                        setChannels((prev) => ({ ...prev, [row.invoice.id]: 'whatsapp' }))
                      }
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                        channel === 'whatsapp' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'
                      }`}
                      aria-pressed={channel === 'whatsapp'}
                    >
                      WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => setChannels((prev) => ({ ...prev, [row.invoice.id]: 'email' }))}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                        channel === 'email' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'
                      }`}
                      aria-pressed={channel === 'email'}
                    >
                      Email
                    </button>
                  </div>

                  {channel === 'whatsapp' && (
                    <button
                      type="button"
                      onClick={() => openWhatsApp(row)}
                      disabled={held || sending}
                      className="btn-secondary !py-1.5 disabled:opacity-40"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                      Open WhatsApp
                    </button>
                  )}
                </div>

                {status && status.state !== 'idle' && (
                  <p
                    className={`text-[11px] ${
                      status.state === 'failed'
                        ? 'text-red-600'
                        : status.state === 'sent'
                          ? 'text-emerald-700'
                          : 'text-slate-500'
                    }`}
                  >
                    {status.message}
                  </p>
                )}

                <details className="text-[11px] text-slate-500">
                  <summary className="cursor-pointer font-semibold text-slate-600">Message</summary>
                  <pre className="mt-2 whitespace-pre-wrap font-sans text-slate-600">{row.message}</pre>
                </details>
              </div>
            );
          })}
        </div>

        <div className="p-5 border-t border-slate-100 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-secondary">
            Close
          </button>
          <button
            type="button"
            onClick={() => void sendEmails()}
            disabled={sending || emailCount === 0}
            className="btn-primary"
          >
            <Mail className="w-3.5 h-3.5" />
            {sending ? 'Sending…' : `Send email reminders${emailCount ? ` (${emailCount})` : ''}`}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
