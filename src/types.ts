export interface Client {
  id: string;
  name: string;
  email: string;
  phone?: string;
  company?: string;
  address?: string;
  /** Buyer VAT or tax registration number, printed on documents. */
  taxNumber?: string;
  /** Days after the issue date that payment is due. 0 means due on issue. */
  paymentTermsDays?: number;
  /** Preferred billing currency. Empty means the business default. */
  currency?: string;
  userId: string;
  createdAt: string;
}

export interface InventoryItem {
  id: string;
  name: string;
  sku: string;
  description?: string;
  price: number;
  currency: string;
  quantity: number;
  minStockLevel: number;
  taxRate: number; // default tax rate % for this item
  type?: "product" | "item" | "service"; // item classification
  userId: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceItem {
  id: string;
  description: string;
  quantity: number;
  price: number;
  taxRate: number; // calculated tax rate %
  /** Percent off this line before tax. */
  discountPercent?: number;
  sku?: string;
}

export interface RepeatSchedule {
  interval: 'weekly' | 'monthly';
  nextDate: string;
  active: boolean;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  clientId: string;
  clientName: string;
  clientEmail: string;
  issueDate: string;
  dueDate: string;
  items: InvoiceItem[];
  subtotal: number;
  taxAmount: number;
  total: number;
  currency: string;
  status: "draft" | "sent" | "paid" | "overdue";
  notes?: string;
  /** When false, line tax rates are kept but not charged. */
  vatEnabled?: boolean;
  /** Local schedule. The next draft is created when the app is opened on or after nextDate. */
  repeat?: RepeatSchedule | null;
  /** ISO time of the last overdue reminder sent for this invoice. */
  lastReminderAt?: string;
  userId: string;
  createdAt: string;
  updatedAt: string;
}

export interface Quotation {
  id: string;
  quotationNumber: string;
  clientId: string;
  clientName: string;
  clientEmail: string;
  issueDate: string;
  expiryDate: string;
  items: InvoiceItem[];
  subtotal: number;
  taxAmount: number;
  total: number;
  currency: string;
  status: "draft" | "sent" | "accepted" | "declined";
  notes?: string;
  vatEnabled?: boolean;
  userId: string;
  createdAt: string;
  updatedAt: string;
}

export interface Payment {
  id: string;
  invoiceId: string;
  invoiceNumber?: string;
  clientId: string;
  clientName?: string;
  amount: number;
  paymentDate: string;
  paymentMethod: string; // e.g., "Cash", "Bank Transfer", "Credit Card", "Paypal"
  reference?: string;
  userId: string;
  createdAt: string;
}

export interface BusinessSettings {
  userId: string;
  businessName: string;
  businessEmail: string;
  businessPhone: string;
  businessAddress: string;
  taxId: string; // VAT/GST registration number
  defaultCurrency: string;
  logoUrl?: string; // Company logo data URL (base64) or url
  brandColor?: string; // Preset or custom hex code for branding look
  defaultTaxRate?: number;
  overdueAlertTemplate?: string;
  emailTemplateSubject?: string;
  emailTemplateBody?: string;
  /** EmailJS service ID (e.g. service_xxx) for real outbound email */
  emailjsServiceId?: string;
  /** EmailJS template ID (e.g. template_xxx) */
  emailjsTemplateId?: string;
  /** EmailJS public key */
  emailjsPublicKey?: string;
  /** Printed on invoices, for bank, mobile money, or other payment details. */
  paymentInstructions?: string;
  /**
   * Optional https URL template for paying an invoice online.
   * Tokens: {amount} {currency} {invoice} {email} {client}.
   */
  paymentLinkTemplate?: string;
  /** Optional https chat-completions endpoint for suggesting invoice lines. */
  aiEndpointUrl?: string;
  /** Bearer token for the AI endpoint. Stored with these settings. */
  aiApiKey?: string;
  /** Model name sent to the endpoint. Empty means the request omits model. */
  aiModel?: string;
  invoicePrefix?: string;
  nextInvoiceNumber?: number;
  quotationPrefix?: string;
  nextQuotationNumber?: number;
  /**
   * Units of the currency per 1 USD. Overrides the Frankfurter feed.
   * Use this when the street rate differs from the reference rate.
   */
  manualRates?: Record<string, number>;
  updatedAt?: string;
}

/** Any active ISO 4217 code, plus legacy ZWL. */
export type CurrencyCode = string;
