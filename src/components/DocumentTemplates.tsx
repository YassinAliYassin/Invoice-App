import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Invoice, Quotation, Client } from '../types';
import { formatMoney, minorUnits } from '../utils/currencies';
import { Printer, Download, X, Eye, LayoutGrid, Sliders, Mail, MessageSquare, CheckCircle } from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import { sendBusinessEmail } from '../utils/email-service';
import {
  buildPaymentLink,
  computeDocumentTotals,
  lineAmounts,
  roundMoney,
  sumPaymentsForInvoice,
} from '../utils/billing';
import { buildClientStatement } from '../utils/statements';

export interface DocumentTemplatesProps {
  document: Invoice | Quotation | any;
  type: 'invoice' | 'quotation' | 'statement';
  statementData?: {
    client: Client;
    invoices: Invoice[];
    payments: any[];
    startDate: string;
    endDate: string;
  };
  onClose: () => void;
  businessProfile: {
    businessName: string;
    businessEmail: string;
    businessPhone: string;
    businessAddress: string;
    taxId: string;
    logoUrl?: string;
    brandColor?: string;
  };
}

type TemplateTheme = 'corporate' | 'minimalist' | 'modernTech' | 'elegantSerif';

export const DocumentTemplates: React.FC<DocumentTemplatesProps> = ({
  document,
  type,
  statementData,
  onClose,
  businessProfile
}) => {
  const { clients, settings, payments, convertCurrency } = useBusiness();
  const [theme, setTheme] = useState<TemplateTheme>('corporate');
  const [accentColor, setAccentColor] = useState(businessProfile.brandColor || '#16a477');
  const [padding, setPadding] = useState<'normal' | 'compact' | 'spacious'>('normal');
  const [showWatermark, setShowWatermark] = useState(true);
  const [emailBusy, setEmailBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // PDF Export function
  const handleExportPDF = async () => {
    if (isStatement) {
      window.print();
      return;
    }
    try {
      const { downloadSalesPdf } = await import('../utils/pdf-text');
      await downloadSalesPdf({
        kind: isInvoice ? 'invoice' : 'quote',
        number: docNo,
        status: document?.status,
        vatEnabled: document?.vatEnabled,
        businessName: businessProfile.businessName,
        businessLines: [
          businessProfile.businessAddress,
          businessProfile.businessEmail,
          businessProfile.businessPhone,
          businessProfile.taxId ? `VAT ${businessProfile.taxId}` : '',
        ].filter(Boolean),
        clientName: clientName || 'Client',
        clientLines: [clientEmail, clientPhone, clientAddress].filter(Boolean),
        issueDate: isInvoice || isQuotation ? document?.issueDate || '' : '',
        secondLabel: dueLabel || 'Date',
        secondDate: dueValue || '',
        currency: docCurrency,
        lines: items.map((item: { description: string; quantity: number; price: number; taxRate?: number; discountPercent?: number }) => {
          const amounts = lineAmounts(
            { ...item, taxRate: item.taxRate || 0 },
            vatOn,
            minorUnits(docCurrency)
          );
          return {
            description: item.description,
            quantity: item.quantity,
            price: money(item.price),
            tax: vatOn ? `${item.taxRate || 0}%` : '-',
            total: money(amounts.total),
          };
        }),
        totals: [
          { label: 'Subtotal', value: money(document?.subtotal || 0) },
          ...(priced && priced.discountAmount > 0
            ? [{ label: 'Discount', value: money(priced.discountAmount) }]
            : []),
          ...(priced?.vatBreakdown || []).map((bucket) => ({
            label: vatOn ? `VAT ${bucket.rate}%` : 'VAT',
            value: money(bucket.tax),
          })),
          { label: 'Total', value: money(document?.total || 0) },
        ],
        notes: document?.notes,
        paymentInstructions: settings.paymentInstructions,
        paymentLink: invoicePaymentLink,
      });
    } catch (error) {
      console.error('PDF Generation Error:', error);
      setNotice({
        kind: 'error',
        text: error instanceof Error ? error.message : 'The PDF could not be saved.',
      });
    }
  };

  const handleEmailShare = async () => {
    setNotice(null);
    const docTypeLabel = isInvoice
      ? document?.status === 'paid'
        ? 'Official Receipt'
        : 'Invoice'
      : isQuotation
        ? 'Quotation Proposal'
        : 'Statement Period';
    const subject = `${businessProfile.businessName} - ${docTypeLabel} ${docNo}`;
    let body = `Dear ${clientName || 'Valued Client'},\n\n`;
    if (isInvoice) {
      body += `Please find the Invoice / Receipt details below:\nRef No: ${docNo}\nTotal Amount: ${money(document?.total || 0)}\nDue Date: ${document?.dueDate || 'Upon receipt'}\n\n`;
    } else if (isQuotation) {
      body += `Please find the Quotation Proposal details below:\nRef No: ${docNo}\nTotal Amount: ${money(document?.total || 0)}\nValid Until: ${document?.expiryDate || 'N/A'}\n\n`;
    } else {
      body += `Please find your Financial Statement overview below:\nPeriod: ${dateValue}\nOutstanding Balance: ${money(stats.balance)}\n\n`;
    }
    if (invoicePaymentLink) {
      body += `Pay online: ${invoicePaymentLink}\n\n`;
    }
    body += `Kindly export the PDF of your document from your Portal view to view all line items and tax breakdowns.\n\nBest regards,\n${businessProfile.businessName}`;

    if (!clientEmail) {
      setNotice({ kind: 'error', text: 'No client email on this document.' });
      return;
    }

    setEmailBusy(true);
    try {
      const result = await sendBusinessEmail(
        {
          to: clientEmail,
          toName: clientName,
          subject,
          body,
          fromName: businessProfile.businessName,
          fromEmail: businessProfile.businessEmail,
          replyTo: businessProfile.businessEmail,
        },
        settings
      );
      setNotice({
        kind: result.success ? 'success' : 'error',
        text: result.message || (result.success ? 'Email ready.' : 'Failed to send email.'),
      });
    } finally {
      setEmailBusy(false);
    }
  };

  const handleWhatsAppShare = () => {
    const docTypeLabel = isInvoice ? (document?.status === 'paid' ? 'Official Receipt 📄' : 'Invoice 📄') : isQuotation ? 'Quotation Proposal 📋' : 'Financial Statement 📊';
    let msg = `*${businessProfile.businessName}* has shared a new document:\n\n`;
    msg += `*Type:* ${docTypeLabel}\n`;
    msg += `*Ref No:* ${docNo}\n`;
    if (isInvoice) {
      msg += `*Total Amount:* ${money(document?.total || 0)}\n`;
      msg += `*Due Date:* ${document?.dueDate || 'Upon receipt'}\n`;
    } else if (isQuotation) {
      msg += `*Total Amount:* ${money(document?.total || 0)}\n`;
      msg += `*Valid Until:* ${document?.expiryDate || 'N/A'}\n`;
    } else {
      msg += `*Period:* ${dateValue}\n`;
      msg += `*Outstanding Balance:* ${money(stats.balance)}\n`;
    }
    if (invoicePaymentLink) {
      msg += `*Pay online:* ${invoicePaymentLink}\n`;
    }
    msg += `\nYou can save this as a PDF or Print directly.`;
    
    // clean phone string of non-numeric except +
    const cleanPhone = clientPhone ? clientPhone.replace(/[^\d+]/g, '') : '';
    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`, '_blank');
  };

  // Color options
  const colors = [
    { name: 'ZimInvoice', value: '#16a477' },
    { name: 'Royal Blue', value: '#2563eb' },
    { name: 'Emerald', value: '#059669' },
    { name: 'Crimson', value: '#dc2626' },
    { name: 'Slate Gray', value: '#475569' },
    { name: 'Goldenrod', value: '#b45309' },
    { name: 'Deep Purple', value: '#7c3aed' },
  ];

  // Fonts maps for themes
  const themeFonts: Record<TemplateTheme, string> = {
    corporate: 'font-sans',
    minimalist: 'font-sans tracking-tight',
    modernTech: 'font-mono text-xs',
    elegantSerif: 'font-serif'
  };

  const getPaddingClass = () => {
    if (padding === 'compact') return 'p-4 sm:p-6';
    if (padding === 'spacious') return 'p-10 sm:p-14';
    return 'p-8 sm:p-10';
  };

  // Extract values
  const isInvoice = type === 'invoice';
  const isQuotation = type === 'quotation';
  const isStatement = type === 'statement';

  const docNo = isInvoice ? document?.invoiceNumber : isQuotation ? document?.quotationNumber : 'STM-REG';
  const clientObj = clients.find(c => c.id === document?.clientId);
  const clientName = isStatement ? statementData?.client.name : document?.clientName;
  const clientEmail = isStatement ? statementData?.client.email : document?.clientEmail;
  const clientAddress = isStatement ? statementData?.client.address : (clientObj?.address || '');
  const clientPhone = isStatement ? statementData?.client.phone : (clientObj?.phone || '');
  const clientTaxNumber = isStatement ? statementData?.client.taxNumber : clientObj?.taxNumber;
  const dateLabel = isInvoice ? 'Issue Date' : isQuotation ? 'Proposal Date' : 'Statement Period';
  const dateValue = isInvoice ? document?.issueDate : isQuotation ? document?.issueDate : `${statementData?.startDate} to ${statementData?.endDate}`;
  const dueLabel = isInvoice ? 'Due Date' : isQuotation ? 'Valid Until' : '';
  const dueValue = isInvoice ? document?.dueDate : isQuotation ? document?.expiryDate : '';

  const items = isStatement ? [] : document?.items || [];
  const vatOn = document?.vatEnabled !== false;
  const docCurrency = document?.currency || settings.defaultCurrency || 'USD';
  const money = (amount: number) => formatMoney(amount, isStatement ? settings.defaultCurrency || 'USD' : docCurrency);
  const priced = !isStatement
    ? computeDocumentTotals(items, { vatEnabled: vatOn, fractionDigits: minorUnits(docCurrency) })
    : null;
  const showDiscount = items.some((item: { discountPercent?: number }) => (item.discountPercent || 0) > 0);

  const statementSummary = statementData
    ? buildClientStatement({
        clientId: statementData.client.id,
        invoices: statementData.invoices,
        payments: statementData.payments,
        startDate: statementData.startDate,
        endDate: statementData.endDate,
        targetCurrency: settings.defaultCurrency || 'USD',
        convert: convertCurrency,
      })
    : null;

  const stats = statementSummary
    ? {
        charged: statementSummary.totalBilled,
        paid: statementSummary.totalCredited,
        balance: statementSummary.balanceOutstanding,
      }
    : { charged: 0, paid: 0, balance: 0 };
  const paidTowardInvoice = isInvoice ? sumPaymentsForInvoice(payments, document?.id || '') : 0;
  const outstandingBalance = isInvoice
    ? roundMoney((Number(document?.total) || 0) - paidTowardInvoice, minorUnits(docCurrency))
    : 0;
  const invoicePaymentLink =
    isInvoice && document?.status !== 'paid'
      ? buildPaymentLink(settings.paymentLinkTemplate, {
          amount: outstandingBalance,
          currency: docCurrency,
          invoiceNumber: document?.invoiceNumber || '',
          clientEmail: clientEmail || '',
          clientName: clientName || '',
        })
      : null;

  return createPortal(
    <div className="safe-screen fixed inset-0 z-[80] flex flex-col md:flex-row bg-[#172b3d]/40 print:bg-white overflow-hidden" role="dialog" aria-modal="true" aria-label="Document preview">
      {/* Style controls stay short on a phone so the invoice itself is on screen. */}
      <div className="w-full md:w-80 max-h-[42vh] md:max-h-none bg-[#ffffff] border-b md:border-b-0 md:border-r border-[#e7edf1] flex flex-col min-h-0 shrink-0 text-[#172b3d] print:hidden">
        <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-2 md:px-6 md:pt-6 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <LayoutGrid className="w-5 h-5 text-[#16a477] shrink-0" />
            <h3 className="font-semibold text-lg text-[#10243a] truncate">Document Styles</h3>
          </div>
          <button type="button" onClick={onClose} className="min-h-11 min-w-11 grid place-items-center rounded-[9px] border border-[#e7edf1] bg-white text-[#10243a]" aria-label="Close preview">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-4 md:px-6 md:pb-6 flex flex-col gap-6">

        {/* Theme select option */}
        <div className="flex flex-col gap-2">
          <label className="text-xs text-[#718096] font-medium">Layout Template</label>
          <div className="grid grid-cols-2 gap-2">
            {(['corporate', 'minimalist', 'modernTech', 'elegantSerif'] as TemplateTheme[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTheme(t)}
                className={`min-h-11 py-2 px-3 text-xs rounded-[9px] border text-left flex flex-col gap-1 transition-all ${
                  theme === t ? 'bg-[#e9f8f2] border-[#16a477] text-[#10243a]' : 'border-[#e7edf1] text-[#536577] hover:border-[#9bdcc5]'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
                <span className="capitalize">{t.replace(/([A-Z])/g, ' $1')}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Accent coloring selectors */}
        <div className="flex flex-col gap-2">
          <label className="text-xs text-[#718096] font-medium">Brand Accent Color</label>
          <div className="grid grid-cols-6 gap-2">
            {colors.map((c) => (
              <button
                key={c.value}
                onClick={() => setAccentColor(c.value)}
                style={{ backgroundColor: c.value }}
                className={`w-11 h-11 sm:w-8 sm:h-8 rounded-full border-2 transition-transform ${
                  accentColor === c.value ? 'border-[#10243a] scale-110' : 'border-transparent'
                }`}
                title={c.name}
              />
            ))}
          </div>
        </div>

        {/* Padding and spacing density controls */}
        <div className="flex flex-col gap-2">
          <label className="text-xs text-[#718096] font-medium font-mono flex items-center gap-1">
            <Sliders className="w-3.5 h-3.5" />
            Content Density / Padding
          </label>
          <div className="grid grid-cols-3 gap-1 rounded-[9px] bg-[#f4f7f8] p-1">
            {(['compact', 'normal', 'spacious'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPadding(p)}
                className={`min-h-11 text-[10px] py-1 px-2 rounded-[7px] capitalize font-medium ${
                  padding === p ? 'bg-white text-[#10243a] shadow-sm' : 'text-[#718096] hover:text-[#10243a]'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {/* Options */}
        <div className="flex flex-col gap-2 mt-2">
          <label className="text-xs text-[#718096] font-medium">Extra Attributes</label>
          <label className="min-h-11 flex items-center gap-2 cursor-pointer text-xs text-[#172b3d] bg-[#f4f7f8] p-2 rounded-[9px]">
            <input
              type="checkbox"
              checked={showWatermark}
              onChange={(e) => setShowWatermark(e.target.checked)}
              className="accent-indigo-500 rounded"
            />
            <span>Include Secured Watermark</span>
          </label>
        </div>

        {/* Export & Share triggers */}
        <div className="flex flex-col gap-2 border-t border-[#e7edf1] pt-5">
          <label className="text-xs text-[#718096] font-medium">Share & Core Exports</label>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={handleEmailShare}
              disabled={emailBusy}
              className="min-h-11 py-2.5 px-3 bg-[#10243a] hover:bg-[#203d55] text-white rounded-[9px] text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer border border-[#10243a] disabled:opacity-50"
              title="Share via Mail"
            >
              <Mail className="w-3.5 h-3.5 text-blue-400" />
              {emailBusy ? 'Sending…' : 'Email PDF'}
            </button>
            <button
              onClick={handleWhatsAppShare}
              className="min-h-11 py-2.5 px-3 bg-[#10243a] hover:bg-[#203d55] text-white rounded-[9px] text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer border border-[#10243a]"
              title="Share via WhatsApp"
            >
              <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
              WhatsApp
            </button>
          </div>
          {notice && (
            <div
              role="status"
              className={`rounded-[9px] border px-3 py-2 text-xs leading-relaxed ${
                notice.kind === 'success'
                  ? 'bg-[#e9f8f2] border-[#9bdcc5] text-[#0e805d]'
                  : 'bg-[#ffeded] border-[#f3c7c7] text-[#b34545]'
              }`}
            >
              {notice.text}
            </div>
          )}
        </div>

        {/* Action Trigger Buttons */}
        <div className="flex flex-col gap-2 mt-auto pt-6 border-t border-[#e7edf1]">
          <button
            onClick={handleExportPDF}
            className="min-h-11 w-full bg-[#16a477] hover:bg-[#0e805d] text-white py-2.5 rounded flex items-center justify-center gap-2 font-medium text-sm transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Download as PDF
          </button>
          
          <div className="text-[10px] text-neutral-500 text-center font-mono">
            Optimized for standard letters/A4 pages. Generates durable PDF via system print/save dialog.
          </div>
        </div>
        </div>
      </div>

      {/* Main Document Canvas Live Preview Panel */}
      <div id="print-sheet-wrapper" className="flex-1 min-h-0 min-w-0 bg-[#10243a] print:bg-white overflow-y-auto overflow-x-hidden p-4 sm:p-8 flex justify-center">
        <div
          id="print-sheet"
          className={`w-full max-w-3xl min-w-0 overflow-hidden bg-white text-[#172b3d] rounded-lg shadow-sm border border-[#e7edf1] relative transition-all ${themeFonts[theme]} ${getPaddingClass()} print:shadow-none print:border-0 print:p-0 my-auto h-fit`}
        >
          {/* SECURED WATERMARK BADGE */}
          {showWatermark && (
            <div className="absolute top-4 right-4 text-[9px] text-zinc-400 border border-zinc-200 p-1 px-2 rounded-full font-mono flex items-center gap-1 pointer-events-none print:hidden">
              <CheckCircle className="w-3 h-3 text-emerald-500" />
              Verified Document Suite
            </div>
          )}

          {/* DOCUMENT HEADER BANNER */}
          <div className="flex flex-col sm:flex-row justify-between items-start gap-6 border-b border-zinc-100 pb-8 mb-8" style={{ borderBottomColor: `${accentColor}15` }}>
            <div>
              <div className="flex items-center gap-3 mb-2">
                {businessProfile.logoUrl ? (
                  <img src={businessProfile.logoUrl} alt="Company Logo" className="w-16 h-12 object-contain shrink-0 rounded" />
                ) : (
                  <div className="w-8 h-8 rounded shrink-0 flex items-center justify-center text-white text-sm font-bold font-mono" style={{ backgroundColor: accentColor }}>
                    {businessProfile.businessName.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <h1 className="text-2xl font-bold tracking-tight text-neutral-800">{businessProfile.businessName}</h1>
              </div>
              <div className="text-xs text-zinc-500 flex flex-col gap-0.5">
                <span>{businessProfile.businessAddress}</span>
                <span>Email: {businessProfile.businessEmail}</span>
                <span>Phone: {businessProfile.businessPhone}</span>
                {businessProfile.taxId && <span className="font-mono mt-1 text-zinc-600 font-medium">VAT/GST: {businessProfile.taxId}</span>}
              </div>
            </div>

            <div className="text-right sm:text-right">
              <h2 className="font-display text-3xl tracking-tight mb-2 text-[#172b3d]">
                {isInvoice
                  ? document?.status === 'paid'
                    ? 'Receipt'
                    : document?.vatEnabled !== false
                      ? 'Tax invoice'
                      : 'Invoice'
                  : isQuotation
                    ? 'Quotation'
                    : 'Statement'}
              </h2>
              <p className="text-[11px] font-semibold uppercase tracking-wider mb-2" style={{ color: accentColor }}>
                {document?.status || 'draft'}
              </p>
              <div className="text-xs text-zinc-500 font-mono">
                <span className="font-semibold text-zinc-700">Ref No:</span> {docNo}
              </div>
            </div>
          </div>

          {/* RECIPIENT AND DATES OVERVIEW BLOCK */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-10">
            <div>
              <h3 className="text-xs font-black uppercase text-zinc-400 tracking-wider mb-2">BILL TO</h3>
              <div>
                <p className="text-base font-bold text-zinc-800">{clientName}</p>
                <div className="text-xs text-zinc-500 flex flex-col gap-0.5 mt-1">
                  <span>{clientEmail}</span>
                  {clientPhone && <span>Phone: {clientPhone}</span>}
                  {clientAddress && <span>Address: {clientAddress}</span>}
                  {clientTaxNumber && <span>VAT / tax no: {clientTaxNumber}</span>}
                </div>
              </div>
            </div>

            <div className="md:text-right">
              <h3 className="text-xs font-black uppercase text-zinc-400 tracking-wider mb-2">METRICS SUMMARY</h3>
              <div className="text-xs text-zinc-600 flex flex-col gap-1.5 justify-end">
                <div className="flex justify-between md:justify-end gap-x-4">
                  <span className="font-semibold text-zinc-400">{dateLabel}:</span>
                  <span className="font-mono">{dateValue}</span>
                </div>
                {dueValue && (
                  <div className="flex justify-between md:justify-end gap-x-4">
                    <span className="font-semibold text-zinc-400">{dueLabel}:</span>
                    <span className="font-mono text-zinc-800 font-bold">{dueValue}</span>
                  </div>
                )}
                {!isStatement && (
                  <div className="flex justify-between md:justify-end gap-x-4">
                    <span className="font-semibold text-zinc-400">Currency Code:</span>
                    <span className="font-mono uppercase font-bold text-zinc-700">{document?.currency}</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* STATEMENT GRID CONTENT */}
          {isStatement && statementData && (
            <div className="mb-8">
              <div className="grid grid-cols-3 gap-2 text-center mb-6">
                <div className="bg-zinc-50 rounded p-3 text-center border border-zinc-100">
                  <p className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold mb-0.5">Total Invoiced</p>
                  <p className="text-base font-black text-zinc-800">{money(stats.charged)}</p>
                </div>
                <div className="bg-zinc-50 rounded p-3 text-center border border-zinc-100">
                  <p className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold mb-0.5">Total Paid</p>
                  <p className="text-base font-black text-zinc-800" style={{ color: '#059669' }}>{money(stats.paid)}</p>
                </div>
                <div className="bg-zinc-50 rounded p-3 text-center border border-zinc-100">
                  <p className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold mb-0.5">Total Outstanding</p>
                  <p className="text-base font-black text-zinc-800" style={{ color: stats.balance > 0 ? accentColor : '#059669' }}>
                    {money(stats.balance)}
                  </p>
                </div>
              </div>

              <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-3">LEDGER STATEMENT TRANSACTIONS</h4>
              <table className="w-full text-left text-xs text-zinc-600">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200">
                    <th className="py-2.5 px-3 font-semibold text-zinc-600">Date</th>
                    <th className="py-2.5 px-3 font-semibold text-zinc-600">Reference / Activity</th>
                    <th className="py-2.5 px-3 font-semibold text-zinc-600 text-right">Invoiced</th>
                    <th className="py-2.5 px-3 font-semibold text-zinc-600 text-right">Credit / Paid</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 font-mono">
                  {(statementSummary?.ledger || []).map((entry) => (
                    <tr key={entry.id} className="hover:bg-zinc-50/50">
                      <td className="py-2.5 px-3 whitespace-nowrap">{entry.date}</td>
                      <td className={`py-2.5 px-3 font-sans ${entry.kind === 'payment' ? 'text-emerald-600' : ''}`}>
                        {entry.description}
                      </td>
                      <td className="py-2.5 px-3 text-right text-zinc-800 whitespace-nowrap tabular-nums">
                        {entry.kind === 'invoice' ? formatMoney(entry.debit, entry.currency) : '-'}
                      </td>
                      <td className="py-2.5 px-3 text-right text-emerald-600 whitespace-nowrap tabular-nums">
                        {entry.kind === 'payment' ? `(${formatMoney(entry.credit, entry.currency)})` : '-'}
                      </td>
                    </tr>
                  ))}
                  {(!statementSummary || statementSummary.ledger.length === 0) && (
                    <tr>
                      <td colSpan={4} className="py-8 text-center font-sans text-zinc-400">Zero transactions recorded during this period range.</td>
                    </tr>
                  )}
                </tbody>
              </table>
              {statementSummary?.mixedCurrencies && (
                <p className="mt-2 text-[10px] text-zinc-500">
                  Summary totals are converted into {settings.defaultCurrency || 'USD'}. Individual rows show their original currency.
                </p>
              )}
            </div>
          )}

          {/* STANDARD LINE ITEMS GRID (For Invoices/Quotes) */}
          {!isStatement && (
            <div className="mb-10 max-w-full overflow-x-auto">
              <table className="w-full text-left text-xs text-zinc-600 border-collapse">
                <thead>
                  <tr className="border-b-2 border-zinc-100 font-semibold" style={{ borderBottomColor: `${accentColor}20` }}>
                    <th className="py-3 px-1 text-zinc-600 uppercase tracking-wider text-[10px]">Description</th>
                    <th className="hidden sm:table-cell py-3 px-3 text-zinc-600 uppercase tracking-wider text-[10px] text-center">SKU</th>
                    <th className="py-3 px-1 sm:px-3 text-zinc-600 uppercase tracking-wider text-[10px] text-right whitespace-nowrap sm:w-16">Qty</th>
                    <th className="py-3 px-1 sm:px-3 text-zinc-600 uppercase tracking-wider text-[10px] text-right whitespace-nowrap sm:w-24">Price</th>
                    {showDiscount && (
                      <th className="py-3 px-1 sm:px-3 text-zinc-600 uppercase tracking-wider text-[10px] text-right sm:w-16">Disc</th>
                    )}
                    <th className="hidden sm:table-cell py-3 px-3 text-zinc-600 uppercase tracking-wider text-[10px] text-right w-16">VAT %</th>
                    <th className="py-3 px-1 sm:px-3 text-zinc-600 uppercase tracking-wider text-[10px] text-right whitespace-nowrap sm:w-28">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 font-sans">
                  {items.map((item: any) => {
                    const amounts = lineAmounts(item, vatOn, minorUnits(docCurrency));
                    return (
                      <tr key={item.id} className="hover:bg-zinc-50/30">
                        <td className="py-3.5 px-1 break-words">
                          <p className="font-bold text-zinc-800 text-sm">{item.description}</p>
                        </td>
                        <td className="hidden sm:table-cell py-3.5 px-3 text-center text-zinc-400 font-mono text-[10px] uppercase">
                          {item.sku || 'N/A'}
                        </td>
                        <td className="py-3.5 px-1 sm:px-3 text-right font-mono text-zinc-700">
                          {item.quantity}
                        </td>
                        <td className="py-3.5 px-1 sm:px-3 text-right font-mono text-zinc-700">
                          {money(item.price)}
                        </td>
                        {showDiscount && (
                          <td className="py-3.5 px-1 sm:px-3 text-right font-mono text-zinc-400">
                            {item.discountPercent || 0}%
                          </td>
                        )}
                        <td className="hidden sm:table-cell py-3.5 px-3 text-right font-mono text-zinc-400">
                          {vatOn ? `${item.taxRate || 0}%` : '—'}
                        </td>
                        <td className="py-3.5 px-1 sm:px-3 text-right font-mono font-bold text-zinc-800">
                          {money(amounts.total)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* DYNAMIC TAX SUB-BREAKDOWNS AND GRAND TOTAL SUMS */}
          {!isStatement && (
            <div className="flex flex-col sm:flex-row justify-between items-start gap-8 border-t border-zinc-100 pt-8" style={{ borderTopColor: `${accentColor}15` }}>
              <div className="flex-1 max-w-md">
                <h4 className="text-xs font-black uppercase text-zinc-400 tracking-wider mb-2">TERMS & SPECIAL NOTES</h4>
                <p className="text-xs text-zinc-500 leading-relaxed whitespace-pre-line">
                  {document?.notes || 'Payment is requested on or before the designated due date. Thank you for your continued operations and business.'}
                </p>
                {settings.paymentInstructions?.trim() && (
                  <p className="text-xs text-zinc-600 leading-relaxed whitespace-pre-line mt-3">
                    <span className="font-bold text-zinc-500">How to pay. </span>
                    {settings.paymentInstructions.trim()}
                  </p>
                )}
                {invoicePaymentLink && (
                  <p className="text-xs text-zinc-600 leading-relaxed mt-3 break-all">
                    <span className="font-bold text-zinc-500">Pay online. </span>
                    <a
                      href={invoicePaymentLink}
                      target="_blank"
                      rel="noreferrer"
                      className="text-blue-700 underline"
                    >
                      {invoicePaymentLink}
                    </a>
                  </p>
                )}
                
                {/* Micro-signature or validation details */}
                <div className="mt-8 border-t border-dashed border-zinc-200 pt-4 print:hidden">
                  <div className="text-[10px] text-zinc-400 leading-tight">
                    This document was compiled and authorized securely using the Business Invoice & Inventory cloud services. Reference hash: <span className="font-mono">{document?.id?.toUpperCase() || 'SUITE-MEMBER'}</span>
                  </div>
                </div>
              </div>

              <div className="w-full sm:w-72 shrink-0">
                <div className="divide-y divide-zinc-100 text-xs text-zinc-600">
                  <div className="flex justify-between py-2">
                    <span className="text-zinc-500">Subtotal Amount:</span>
                    <span className="font-mono">{money(document?.subtotal || 0)}</span>
                  </div>
                  {priced && priced.discountAmount > 0 && (
                    <div className="flex justify-between py-2">
                      <span className="text-zinc-500">Discount:</span>
                      <span className="font-mono">{money(priced.discountAmount)}</span>
                    </div>
                  )}
                  {(priced?.vatBreakdown.length ? priced.vatBreakdown : [{ rate: 0, taxable: 0, tax: document?.taxAmount || 0 }]).map((bucket) => (
                    <div key={bucket.rate} className="flex justify-between py-2">
                      <span className="text-zinc-500">{vatOn ? `VAT ${bucket.rate}%` : 'VAT'}:</span>
                      <span className="font-mono">{money(bucket.tax)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between py-3.5 text-base font-black text-zinc-900" style={{ borderTopColor: `${accentColor}40` }}>
                    <span style={{ color: accentColor }}>Total Amount:</span>
                    <span className="font-mono">{money(document?.total || 0)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* FOOTER METADATA MARKUP */}
          <div className="mt-16 pt-6 border-t border-[#e7edf1] text-[#718096] text-[11px] leading-relaxed">
            <p>Not a ZIMRA fiscal tax invoice.</p>
            <p className="mt-1 font-semibold text-[#172b3d]">ziminvoice.com</p>
          </div>

        </div>
      </div>

    </div>,
    window.document.body
  );
};
