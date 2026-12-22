import React, { useState, useEffect } from 'react';
import { useUnsavedDraft } from '../utils/unsaved-draft';
import { useBusiness } from '../context/BusinessContext';
import { useNav } from '../context/NavContext';
import { CurrencyCode } from '../types';
import { CurrencyPicker } from './ui/CurrencyPicker';
import { AccountPasswordCard } from './AccountPasswordCard';
import { RatePanel } from './ui/RatePanel';
import { Building2, Save, Mail, CheckCircle, Sliders, AlertCircle, Upload, Trash2, Palette, Image as ImageIcon, Send, Eye, EyeOff, Sparkles } from 'lucide-react';
import { isEmailConfigured } from '../utils/email-service';
import { aiEndpointError } from '../utils/ai-helpers';
import {
  DEFAULT_REMINDER_TEMPLATE,
  paymentLinkTemplateError,
  rateOr,
  validateBusinessSettings,
} from '../utils/billing';

const BRAND_PRESETS = [
  { name: 'ZimInvoice Green', hex: '#16a477' },
  { name: 'Classic Blue', hex: '#2563eb' },
  { name: 'Emerald Green', hex: '#059669' },
  { name: 'African Amber', hex: '#d97706' },
  { name: 'Royal Purple', hex: '#7c3aed' },
  { name: 'Corporate Indigo', hex: '#4f46e5' },
  { name: 'Crimson Red', hex: '#dc2626' },
  { name: 'Charcoal Noir', hex: '#374151' }
];

export const SettingsModule: React.FC = () => {
  const { settings, saveSettings, user } = useBusiness();
  const { settingsView } = useNav();
  const [successMsg, setSuccessMsg] = useState('');
  const [errorLocal, setErrorLocal] = useState('');
  const [settingsTouched, setSettingsTouched] = useState(false);
  useUnsavedDraft('settings-editor', settingsTouched);

  const [businessName, setBusinessName] = useState(settings.businessName || '');
  const [businessEmail, setBusinessEmail] = useState(settings.businessEmail || user?.email || '');
  const [businessPhone, setBusinessPhone] = useState(settings.businessPhone || '');
  const [businessAddress, setBusinessAddress] = useState(settings.businessAddress || '');
  const [taxId, setTaxId] = useState(settings.taxId || '');
  const [defaultCurrency, setDefaultCurrency] = useState<CurrencyCode>((settings.defaultCurrency as CurrencyCode) || 'USD');
  const [defaultTaxRate, setDefaultTaxRate] = useState<number>(rateOr(settings.defaultTaxRate, 15));
  const [invoicePrefix, setInvoicePrefix] = useState(settings.invoicePrefix || 'INV-');
  const [nextInvoiceNumber, setNextInvoiceNumber] = useState(settings.nextInvoiceNumber || 1);
  const [quotationPrefix, setQuotationPrefix] = useState(settings.quotationPrefix || 'QT-');
  const [nextQuotationNumber, setNextQuotationNumber] = useState(settings.nextQuotationNumber || 1);
  const [paymentInstructions, setPaymentInstructions] = useState(settings.paymentInstructions || '');
  const [paymentLinkTemplate, setPaymentLinkTemplate] = useState(settings.paymentLinkTemplate || '');
  const [logoUrl, setLogoUrl] = useState<string>(settings.logoUrl || '');
  const [brandColor, setBrandColor] = useState<string>(settings.brandColor || '#16a477');
  const [overdueAlertTemplate, setOverdueAlertTemplate] = useState(
    settings.overdueAlertTemplate || DEFAULT_REMINDER_TEMPLATE
  );
  const [emailjsServiceId, setEmailjsServiceId] = useState(settings.emailjsServiceId || '');
  const [emailjsTemplateId, setEmailjsTemplateId] = useState(settings.emailjsTemplateId || '');
  const [emailjsPublicKey, setEmailjsPublicKey] = useState(settings.emailjsPublicKey || '');
  const [aiEndpointUrl, setAiEndpointUrl] = useState(settings.aiEndpointUrl || '');
  const [aiApiKey, setAiApiKey] = useState(settings.aiApiKey || '');
  const [aiModel, setAiModel] = useState(settings.aiModel || '');
  const [showAiKey, setShowAiKey] = useState(false);

  // Keep form in sync when cloud/local settings load or update
  useEffect(() => {
    setBusinessName(settings.businessName || '');
    setBusinessEmail(settings.businessEmail || user?.email || '');
    setBusinessPhone(settings.businessPhone || '');
    setBusinessAddress(settings.businessAddress || '');
    setTaxId(settings.taxId || '');
    setDefaultCurrency((settings.defaultCurrency as CurrencyCode) || 'USD');
    setDefaultTaxRate(rateOr(settings.defaultTaxRate, 15));
    setInvoicePrefix(settings.invoicePrefix || 'INV-');
    setNextInvoiceNumber(settings.nextInvoiceNumber || 1);
    setQuotationPrefix(settings.quotationPrefix || 'QT-');
    setNextQuotationNumber(settings.nextQuotationNumber || 1);
    setPaymentInstructions(settings.paymentInstructions || '');
    setPaymentLinkTemplate(settings.paymentLinkTemplate || '');
    setLogoUrl(settings.logoUrl || '');
    setBrandColor(settings.brandColor || '#16a477');
    setOverdueAlertTemplate(settings.overdueAlertTemplate || DEFAULT_REMINDER_TEMPLATE);
    setEmailjsServiceId(settings.emailjsServiceId || '');
    setEmailjsTemplateId(settings.emailjsTemplateId || '');
    setEmailjsPublicKey(settings.emailjsPublicKey || '');
    setAiEndpointUrl(settings.aiEndpointUrl || '');
    setAiApiKey(settings.aiApiKey || '');
    setAiModel(settings.aiModel || '');
  }, [settings, user?.email]);

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 800 * 1024) { // limit 800kb to stay within storage limits
      setErrorLocal('Please upload a smaller logo image under 800KB for maximum compatibility.');
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setLogoUrl(reader.result as string);
      setErrorLocal('');
    };
    reader.onerror = () => {
      setErrorLocal('Failed to read logo image data. Try another file format.');
    };
    reader.readAsDataURL(file);
  };

  const handleClearLogo = () => {
    setLogoUrl('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMsg('');
    setErrorLocal('');

    const settingsError = validateBusinessSettings({
      businessName,
      businessEmail,
      defaultTaxRate,
      brandColor,
    });
    if (settingsError) {
      setErrorLocal(settingsError);
      return;
    }
    const linkError = paymentLinkTemplateError(paymentLinkTemplate);
    if (linkError) {
      setErrorLocal(linkError);
      return;
    }
    const endpointError = aiEndpointError(aiEndpointUrl);
    if (endpointError) {
      setErrorLocal(endpointError);
      return;
    }

    try {
      await saveSettings({
        businessName,
        businessEmail,
        businessPhone,
        businessAddress,
        taxId,
        defaultCurrency,
        defaultTaxRate,
        invoicePrefix: invoicePrefix.trim() || 'INV-',
        nextInvoiceNumber: Math.max(1, Math.floor(nextInvoiceNumber) || 1),
        quotationPrefix: quotationPrefix.trim() || 'QT-',
        nextQuotationNumber: Math.max(1, Math.floor(nextQuotationNumber) || 1),
        paymentInstructions: paymentInstructions.trim(),
        paymentLinkTemplate: paymentLinkTemplate.trim(),
        manualRates: settings.manualRates,
        overdueAlertTemplate,
        logoUrl,
        brandColor,
        emailjsServiceId: emailjsServiceId.trim(),
        emailjsTemplateId: emailjsTemplateId.trim(),
        emailjsPublicKey: emailjsPublicKey.trim(),
        aiEndpointUrl: aiEndpointUrl.trim(),
        aiApiKey: aiApiKey.trim(),
        aiModel: aiModel.trim(),
      });

      setSettingsTouched(false);
      setSuccessMsg('Corporate presets synchronized successfully!');
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err: any) {
      setErrorLocal(err.message || "Failed to update Settings context.");
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm max-w-4xl font-sans">
      <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4 mb-6">
        <Building2 className="w-5 h-5 text-blue-600" />
        <div>
          <h2 className="page-intro text-sm font-bold text-slate-800 uppercase tracking-widest font-mono">
            {settingsView === 'profile' ? 'Business profile' : 'Settings'}
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            {settingsView === 'profile'
              ? 'Name, address, logo, and the colour printed on invoices.'
              : 'Currency, numbering, payments, reminders, email, and AI drafting.'}
          </p>
        </div>
      </div>

      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 p-3 text-xs rounded-lg mb-6 flex items-center gap-2 font-sans">
          <CheckCircle className="w-4 h-4 text-emerald-500" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorLocal && (
        <div className="bg-red-50 border border-red-200 text-red-600 p-3 text-xs rounded-lg mb-6 flex items-center gap-2 font-sans">
          <AlertCircle className="w-4 h-4" />
          <span>{errorLocal}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        onChange={() => setSettingsTouched(true)}
        onClick={(event) => {
          const target = event.target as HTMLElement | null;
          if (target?.closest('button')) setSettingsTouched(true);
        }}
        className="flex flex-col gap-6 font-sans"
      >
        {settingsView === 'profile' && (
        <>
        {/* Core details row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-xs font-mono font-semibold text-slate-400 uppercase">Registered Company Name *</span>
            <input
              type="text"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className="border border-slate-200 bg-slate-50/50 hover:bg-white focus:bg-white rounded-lg p-2.5 text-xs outline-none focus:border-blue-500 transition-all font-sans"
              required
            />
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-xs font-mono font-semibold text-slate-400 uppercase">Corporate Email Address *</span>
            <input
              type="email"
              value={businessEmail}
              onChange={(e) => setBusinessEmail(e.target.value)}
              className="border border-slate-200 bg-slate-50/50 hover:bg-white focus:bg-white rounded-lg p-2.5 text-xs outline-none focus:border-blue-500 transition-all font-sans"
              required
            />
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-xs font-mono font-semibold text-slate-400 uppercase">Business Hotline Telephone</span>
            <input
              type="text"
              value={businessPhone}
              onChange={(e) => setBusinessPhone(e.target.value)}
              className="border border-slate-200 bg-slate-50/50 hover:bg-white focus:bg-white rounded-lg p-2.5 text-xs outline-none focus:border-blue-500 transition-all font-sans"
            />
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-xs font-mono font-semibold text-slate-400 uppercase">VAT / GST ID Number</span>
            <input
              type="text"
              value={taxId}
              onChange={(e) => setTaxId(e.target.value)}
              placeholder="VAT-US-990123"
              className="border border-slate-200 bg-slate-50/50 hover:bg-white focus:bg-white rounded-lg p-2.5 text-xs outline-none focus:border-blue-500 transition-all font-mono"
            />
          </div>
        </div>

        {/* Home adress info */}
        <div className="flex flex-col gap-1">
          <span className="text-xs font-mono font-semibold text-slate-400 uppercase">Registered Corporate HQ physical Address</span>
          <textarea
            value={businessAddress}
            onChange={(e) => setBusinessAddress(e.target.value)}
            rows={2}
            className="border border-slate-200 bg-slate-50/50 hover:bg-white focus:bg-white rounded-lg p-2.5 text-xs outline-none focus:border-blue-500 transition-all resize-none"
          />
        </div>

        {/* Brand Identity Customization */}
        <div className="border-t border-slate-100 pt-5 flex flex-col gap-4 animate-fade-in">
          <span className="text-xs font-bold text-slate-800 uppercase tracking-widest font-mono flex items-center gap-1.5 animate-pulse">
            <Palette className="w-4 h-4 text-blue-600" />
            Corporate Identity & Brand Styling
          </span>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-slate-50/50 p-4 rounded-xl border border-slate-200">
            {/* Logo upload field */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-mono font-semibold text-slate-400 uppercase">Company Logo Image</span>
              <div className="flex items-center gap-4 bg-white p-3 rounded-lg border border-slate-200">
                {logoUrl ? (
                  <div className="relative w-24 h-20 bg-slate-100 rounded-lg overflow-hidden border border-slate-200 flex items-center justify-center shrink-0">
                    <img src={logoUrl} alt="Company Logo" className="max-w-full max-h-full object-contain p-1" />
                    <button
                      type="button"
                      onClick={handleClearLogo}
                      className="absolute top-1 right-1 bg-red-600 text-white p-1 rounded-full hover:bg-red-700 transition cursor-pointer"
                      title="Remove Logo"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="w-24 h-20 bg-slate-50 border-2 border-dashed border-slate-200 rounded-lg flex flex-col items-center justify-center text-slate-400 shrink-0">
                    <ImageIcon className="w-5 h-5 mb-1" />
                    <span className="text-[9px] font-mono leading-none">No Logo</span>
                  </div>
                )}
                
                <div className="flex-1 flex flex-col gap-1.5 min-w-0">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition cursor-pointer self-start border border-slate-200">
                    <Upload className="w-3.5 h-3.5" />
                    Upload Logo
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleLogoChange}
                      className="hidden"
                    />
                  </label>
                  <p className="text-[10px] text-slate-400 font-sans leading-tight">Supported layouts: PNG, JPEG or SVG. File size limits to under 800KB.</p>
                </div>
              </div>
            </div>

            {/* Color Customizer */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-mono font-semibold text-slate-400 uppercase">Brand Theme Accent Color</span>
              
              <div className="flex flex-wrap gap-2 mb-2">
                {BRAND_PRESETS.map((p) => (
                  <button
                    key={p.hex}
                    type="button"
                    onClick={() => setBrandColor(p.hex)}
                    className="w-7 h-7 rounded-lg border border-slate-200 shadow-sm transition hover:scale-105 active:scale-95 flex items-center justify-center cursor-pointer"
                    style={{ backgroundColor: p.hex }}
                    title={p.name}
                  >
                    {brandColor.toLowerCase() === p.hex.toLowerCase() && (
                      <span className="w-2 h-2 rounded-full bg-white shadow-md inline-block" />
                    )}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 bg-white p-2 border border-slate-200 rounded-lg max-w-xs">
                <input
                  type="color"
                  value={brandColor}
                  onChange={(e) => setBrandColor(e.target.value)}
                  className="w-8 h-8 rounded border border-slate-200 cursor-pointer outline-none bg-transparent"
                />
                <div className="flex flex-col">
                  <span className="text-[9px] font-mono font-bold text-slate-400 uppercase leading-none">Custom Accent Color Hex</span>
                  <input
                    type="text"
                    value={brandColor}
                    onChange={(e) => setBrandColor(e.target.value)}
                    className="text-xs font-mono font-bold text-slate-700 outline-none w-24 bg-transparent uppercase mt-0.5"
                    placeholder="#2563EB"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
        </>
        )}

        {settingsView === 'preferences' && (
        <>
        <AccountPasswordCard />
        {/* Global default multipliers presets */}
        <div className="border-t border-slate-100 pt-5 flex flex-col gap-4">
          <span className="text-xs font-bold text-slate-800 uppercase tracking-widest font-mono flex items-center gap-1.5">
            <Sliders className="w-4 h-4 text-blue-600" />
            Global Defaults Configuration
          </span>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1">
              <CurrencyPicker
                label="Default currency"
                value={defaultCurrency}
                onChange={(code) => setDefaultCurrency(code as CurrencyCode)}
              />
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-xs font-mono font-semibold text-slate-400">Default VAT percentage (%)</span>
              <input
                type="number"
                value={defaultTaxRate}
                onChange={(e) => setDefaultTaxRate(parseInt(e.target.value) || 0)}
                className="border border-slate-200 bg-slate-50 hover:bg-white focus:bg-white rounded-lg p-2.5 text-xs outline-none focus:border-blue-500 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-mono font-semibold text-slate-400">Invoice number prefix</span>
              <input
                type="text"
                value={invoicePrefix}
                onChange={(e) => setInvoicePrefix(e.target.value)}
                className="border border-slate-200 bg-slate-50 hover:bg-white focus:bg-white rounded-lg p-2.5 text-xs outline-none focus:border-blue-500 font-mono"
              />
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-mono font-semibold text-slate-400">Next invoice number</span>
              <input
                type="number"
                min={1}
                value={nextInvoiceNumber}
                onChange={(e) => setNextInvoiceNumber(parseInt(e.target.value, 10) || 1)}
                className="border border-slate-200 bg-slate-50 hover:bg-white focus:bg-white rounded-lg p-2.5 text-xs outline-none focus:border-blue-500 font-mono"
              />
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-mono font-semibold text-slate-400">Quotation number prefix</span>
              <input
                type="text"
                value={quotationPrefix}
                onChange={(e) => setQuotationPrefix(e.target.value)}
                className="border border-slate-200 bg-slate-50 hover:bg-white focus:bg-white rounded-lg p-2.5 text-xs outline-none focus:border-blue-500 font-mono"
              />
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-mono font-semibold text-slate-400">Next quotation number</span>
              <input
                type="number"
                min={1}
                value={nextQuotationNumber}
                onChange={(e) => setNextQuotationNumber(parseInt(e.target.value, 10) || 1)}
                className="border border-slate-200 bg-slate-50 hover:bg-white focus:bg-white rounded-lg p-2.5 text-xs outline-none focus:border-blue-500 font-mono"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-xs font-mono font-semibold text-slate-400">How customers should pay</span>
            <textarea
              value={paymentInstructions}
              onChange={(e) => setPaymentInstructions(e.target.value)}
              rows={3}
              placeholder="Bank name, account number, branch, or mobile-money details."
              className="border border-slate-200 bg-slate-50 hover:bg-white focus:bg-white rounded-lg p-2.5 text-xs outline-none focus:border-blue-500"
            />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs font-mono font-semibold text-slate-400">Online payment link</span>
            <input
              type="text"
              value={paymentLinkTemplate}
              onChange={(e) => setPaymentLinkTemplate(e.target.value)}
              placeholder="https://pay.example.com/checkout?amount={amount}&currency={currency}&ref={invoice}"
              spellCheck={false}
              className="border border-slate-200 bg-slate-50 hover:bg-white focus:bg-white rounded-lg p-2.5 text-xs outline-none focus:border-blue-500 font-mono"
            />
            <p className="text-[10px] text-slate-400">
              Optional https address. Tokens:{' '}
              <span className="font-mono">{'{amount}'}</span>,{' '}
              <span className="font-mono">{'{currency}'}</span>,{' '}
              <span className="font-mono">{'{invoice}'}</span>,{' '}
              <span className="font-mono">{'{email}'}</span>,{' '}
              <span className="font-mono">{'{client}'}</span>.
            </p>
            {paymentLinkTemplateError(paymentLinkTemplate) && (
              <p className="text-[11px] text-red-600" role="alert">
                {paymentLinkTemplateError(paymentLinkTemplate)}
              </p>
            )}
          </div>
          <RatePanel />
        </div>

        {/* Automated prompt template configurations */}
        <div className="border-t border-slate-100 pt-5 flex flex-col gap-2">
          <span className="text-xs font-bold text-slate-800 uppercase tracking-widest font-mono flex items-center gap-1.5">
            <Mail className="w-4 h-4 text-blue-600" />
            Default Overdue Mailer Template Presets
          </span>
          <p className="text-[10px] text-slate-400">
            Used by Send reminders. Variables:{' '}
            <span className="font-mono text-slate-500">{'{clientName}'}</span>,{' '}
            <span className="font-mono text-slate-500">{'{invoiceNumber}'}</span>,{' '}
            <span className="font-mono text-slate-500">{'{balance}'}</span>,{' '}
            <span className="font-mono text-slate-500">{'{totalAmount}'}</span>,{' '}
            <span className="font-mono text-slate-500">{'{dueDate}'}</span>,{' '}
            <span className="font-mono text-slate-500">{'{daysOverdue}'}</span>,{' '}
            <span className="font-mono text-slate-500">{'{paymentLink}'}</span>,{' '}
            <span className="font-mono text-slate-500">{'{businessName}'}</span>.
            {' '}
            {'{totalAmount}'} is the outstanding balance. A payment link is added when the template does not include {'{paymentLink}'}.
          </p>
          
          <textarea
            value={overdueAlertTemplate}
            onChange={(e) => setOverdueAlertTemplate(e.target.value)}
            rows={5}
            className="border border-slate-200 bg-slate-50/50 hover:bg-white focus:bg-white rounded-lg p-3 text-xs outline-none focus:border-blue-500 transition-all leading-relaxed font-mono"
          />
        </div>

        {/* EmailJS outbound email */}
        <div className="border-t border-slate-100 pt-5 flex flex-col gap-4">
          <span className="text-xs font-bold text-slate-800 uppercase tracking-widest font-mono flex items-center gap-1.5">
            <Send className="w-4 h-4 text-blue-600" />
            Email Delivery (EmailJS)
          </span>
          <p className="text-[10px] text-slate-400 leading-relaxed">
            Optional. Create a free account at{' '}
            <a
              href="https://www.emailjs.com/"
              target="_blank"
              rel="noreferrer"
              className="text-blue-600 font-semibold underline"
            >
              emailjs.com
            </a>
            , add an email service + template with variables{' '}
            <code className="font-mono text-slate-500">to_email</code>,{' '}
            <code className="font-mono text-slate-500">subject</code>,{' '}
            <code className="font-mono text-slate-500">message</code>, then paste IDs below.
            Without EmailJS, reminders open your default mail app instead.
          </p>

          <div
            className={`text-[11px] rounded-lg px-3 py-2 border ${
              isEmailConfigured({ emailjsServiceId, emailjsTemplateId, emailjsPublicKey }) ||
              isEmailConfigured(settings)
                ? 'bg-emerald-50 border-emerald-100 text-emerald-700'
                : 'bg-amber-50 border-amber-100 text-amber-800'
            }`}
          >
            {isEmailConfigured({ emailjsServiceId, emailjsTemplateId, emailjsPublicKey }) ||
            isEmailConfigured(settings)
              ? 'EmailJS looks configured — invoice reminders will send in-app.'
              : 'EmailJS not configured yet — mail app fallback is active.'}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-mono font-semibold text-slate-400 uppercase">
                Service ID
              </span>
              <input
                type="text"
                value={emailjsServiceId}
                onChange={(e) => setEmailjsServiceId(e.target.value)}
                placeholder="service_xxxxxxx"
                className="border border-slate-200 bg-slate-50/50 hover:bg-white focus:bg-white rounded-lg p-2.5 text-xs outline-none focus:border-blue-500 font-mono"
                autoComplete="off"
              />
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-mono font-semibold text-slate-400 uppercase">
                Template ID
              </span>
              <input
                type="text"
                value={emailjsTemplateId}
                onChange={(e) => setEmailjsTemplateId(e.target.value)}
                placeholder="template_xxxxxxx"
                className="border border-slate-200 bg-slate-50/50 hover:bg-white focus:bg-white rounded-lg p-2.5 text-xs outline-none focus:border-blue-500 font-mono"
                autoComplete="off"
              />
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-mono font-semibold text-slate-400 uppercase">
                Public Key
              </span>
              <input
                type="text"
                value={emailjsPublicKey}
                onChange={(e) => setEmailjsPublicKey(e.target.value)}
                placeholder="xxxxxxxxxxxx"
                className="border border-slate-200 bg-slate-50/50 hover:bg-white focus:bg-white rounded-lg p-2.5 text-xs outline-none focus:border-blue-500 font-mono"
                autoComplete="off"
              />
            </div>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-5 flex flex-col gap-4">
          <span className="text-xs font-bold text-slate-800 uppercase tracking-widest font-mono flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-blue-600" />
            AI invoice drafting
          </span>
          <p className="text-[10px] text-slate-400 leading-relaxed">
            Optional. Paste an https chat-completions endpoint. Suggested lines stay on the invoice
            form until you add them.
          </p>
          <div className="flex flex-col gap-1">
            <span className="text-xs font-mono font-semibold text-slate-400 uppercase">AI endpoint</span>
            <input
              type="text"
              value={aiEndpointUrl}
              onChange={(e) => setAiEndpointUrl(e.target.value)}
              placeholder="https://api.example.com/v1/chat/completions"
              spellCheck={false}
              autoComplete="off"
              className="border border-slate-200 bg-slate-50/50 hover:bg-white focus:bg-white rounded-lg p-2.5 text-xs outline-none focus:border-blue-500 font-mono"
            />
            {aiEndpointError(aiEndpointUrl) && (
              <p className="text-[11px] text-red-600" role="alert">
                {aiEndpointError(aiEndpointUrl)}
              </p>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-mono font-semibold text-slate-400 uppercase">API key</span>
              <div className="flex gap-2">
                <input
                  type={showAiKey ? 'text' : 'password'}
                  value={aiApiKey}
                  onChange={(e) => setAiApiKey(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  className="flex-1 border border-slate-200 bg-slate-50/50 hover:bg-white focus:bg-white rounded-lg p-2.5 text-xs outline-none focus:border-blue-500 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowAiKey((current) => !current)}
                  className="btn-secondary !px-3"
                  aria-pressed={showAiKey}
                >
                  {showAiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  {showAiKey ? 'Hide' : 'Show'}
                </button>
              </div>
              <p className="text-[10px] text-slate-500 leading-relaxed">
                This key is stored with your business settings and is visible to anyone signed in to
                this browser or account. Use a key with a spending limit.
              </p>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-mono font-semibold text-slate-400 uppercase">Model</span>
              <input
                type="text"
                value={aiModel}
                onChange={(e) => setAiModel(e.target.value)}
                placeholder="Leave blank to omit"
                spellCheck={false}
                autoComplete="off"
                className="border border-slate-200 bg-slate-50/50 hover:bg-white focus:bg-white rounded-lg p-2.5 text-xs outline-none focus:border-blue-500 font-mono"
              />
              <p className="text-[10px] text-slate-400">
                Sent only when filled in. An empty model is left out of the request.
              </p>
            </div>
          </div>
        </div>
        </>
        )}

        <div className="border-t border-slate-100 pt-4 flex justify-end font-sans">
          <button
            type="submit"
            className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-6 rounded-lg text-xs flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Synchronize Parameters Preset
          </button>
        </div>

      </form>
      <p className="mt-6 text-center text-[11px] text-[#5c6875]">
        <a href="/terms" className="font-semibold text-[#0e805d] hover:text-[#087653]">
          Terms
        </a>
        <span aria-hidden="true"> · </span>
        <a href="/privacy" className="font-semibold text-[#0e805d] hover:text-[#087653]">
          Privacy
        </a>
      </p>
    </div>
  );
};
