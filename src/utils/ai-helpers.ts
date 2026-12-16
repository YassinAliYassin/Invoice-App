/**
 * Client-side helpers for optional AI invoice drafting.
 * The browser calls an https endpoint the business configures. There is no server proxy.
 */

import { minorUnits } from './currencies';
import { roundMoney, validateDocumentDraft, type LineDraft } from './billing';

export const AI_NOT_CONFIGURED_MESSAGE =
  'Add an AI endpoint in Settings to suggest invoice lines.';

export const AI_REQUEST_TIMEOUT_MS = 30_000;

export interface AIInvoiceSuggestion {
  description: string;
  quantity: number;
  price: number;
  taxRate: number;
}

export interface InvoiceSuggestionContext {
  currency?: string;
  businessName?: string;
  defaultTaxRate?: number;
  aiEndpointUrl?: string;
  aiApiKey?: string;
  aiModel?: string;
}

/** Blank is allowed. Any other value must be an https URL. */
export function aiEndpointError(url: string | null | undefined): string | null {
  const raw = typeof url === 'string' ? url.trim() : '';
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' || !parsed.hostname) {
      return 'AI endpoint must be an https URL.';
    }
  } catch {
    return 'AI endpoint must be an https URL.';
  }
  return null;
}

export function generateInvoiceSummary(
  invoices: { status?: string; total?: number }[],
  quotations: unknown[]
): string {
  const totalRevenue = invoices
    .filter((invoice) => invoice.status === 'paid')
    .reduce((sum, invoice) => sum + (invoice.total || 0), 0);
  const openAmount = invoices
    .filter((invoice) => invoice.status !== 'paid')
    .reduce((sum, invoice) => sum + (invoice.total || 0), 0);
  const revenue = roundMoney(totalRevenue).toFixed(2);
  const open = roundMoney(openAmount).toFixed(2);
  return `Revenue: $${revenue} | Open: $${open} | Active Quotations: ${quotations.length}`;
}

function systemPrompt(context: InvoiceSuggestionContext): string {
  const currency = (context.currency || 'USD').trim() || 'USD';
  const business = (context.businessName || 'the business').trim() || 'the business';
  const tax =
    typeof context.defaultTaxRate === 'number' && Number.isFinite(context.defaultTaxRate)
      ? context.defaultTaxRate
      : 0;
  return [
    `You draft invoice lines for ${business}. Prices are in ${currency}.`,
    `The usual tax rate is ${tax}%.`,
    'Reply with JSON only, no markdown and no explanation.',
    'Use this shape: {"items":[{"description":"string","quantity":number,"price":number,"taxRate":number}]}',
    'quantity must be greater than zero, price must be zero or greater, and taxRate must be from 0 to 100.',
  ].join(' ');
}

function stripFence(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (fenced ? fenced[1] : text).trim();
}

function parseJsonContent(text: string): unknown {
  const body = stripFence(text);
  try {
    return JSON.parse(body);
  } catch {
    const start = body.indexOf('{');
    const end = body.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(body.slice(start, end + 1));
      } catch {
        /* fall through */
      }
    }
    const arrayStart = body.indexOf('[');
    const arrayEnd = body.lastIndexOf(']');
    if (arrayStart >= 0 && arrayEnd > arrayStart) {
      try {
        return JSON.parse(body.slice(arrayStart, arrayEnd + 1));
      } catch {
        /* fall through */
      }
    }
    throw new Error('The AI response was not valid JSON.');
  }
}

function asFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

function rawItems(parsed: unknown): unknown[] {
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { items?: unknown }).items)) {
    return (parsed as { items: unknown[] }).items;
  }
  throw new Error('The AI response did not include line items.');
}

function acceptLines(rows: unknown[], currency: string): AIInvoiceSuggestion[] {
  if (rows.length === 0) {
    throw new Error('The AI response did not include any line items.');
  }
  const digits = minorUnits(currency);
  const lines: LineDraft[] = rows.map((row, index) => {
    if (!row || typeof row !== 'object') {
      throw new Error(`Suggested line ${index + 1} is not an item.`);
    }
    const record = row as Record<string, unknown>;
    const description = typeof record.description === 'string' ? record.description.trim() : '';
    const quantity = asFiniteNumber(record.quantity);
    const price = asFiniteNumber(record.price);
    const taxRate = asFiniteNumber(record.taxRate);
    if (!description) {
      throw new Error(`Suggested line ${index + 1} needs a description.`);
    }
    if (quantity === null || quantity <= 0) {
      throw new Error(`Suggested line ${index + 1} needs a quantity greater than zero.`);
    }
    if (price === null || price < 0) {
      throw new Error(`Suggested line ${index + 1} needs a price of zero or greater.`);
    }
    if (taxRate === null || taxRate < 0 || taxRate > 100) {
      throw new Error(`Suggested line ${index + 1} needs a tax rate between 0 and 100.`);
    }
    return {
      description,
      quantity,
      price: roundMoney(price, digits),
      taxRate,
    };
  });

  const checked = validateDocumentDraft({
    clientId: 'ai-review',
    number: 'AI-DRAFT',
    numberLabel: 'Invoice number',
    issueDate: '2026-01-01',
    endDate: '2026-01-01',
    endLabel: 'Due date',
    items: lines,
  });
  if (checked.error || checked.items.length !== lines.length) {
    throw new Error(checked.error || 'The suggested lines could not be used on an invoice.');
  }
  return checked.items.map((item) => ({
    description: item.description.trim(),
    quantity: item.quantity,
    price: item.price,
    taxRate: item.taxRate,
  }));
}

function messageFromContent(payload: unknown): string {
  if (!payload || typeof payload !== 'object') {
    throw new Error('The AI response was not a chat completion.');
  }
  const choices = (payload as { choices?: unknown }).choices;
  const first = Array.isArray(choices) ? choices[0] : undefined;
  const content =
    first && typeof first === 'object'
      ? (first as { message?: { content?: unknown } }).message?.content
      : undefined;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('The AI response did not include a message.');
  }
  return content;
}

/**
 * Ask the configured https endpoint for invoice lines.
 * Throws a user-facing Error when the endpoint is missing, the call fails, or the JSON is unusable.
 */
export async function suggestInvoiceItems(
  prompt: string,
  context: InvoiceSuggestionContext = {}
): Promise<AIInvoiceSuggestion[]> {
  const request = prompt.trim();
  if (!request) {
    throw new Error('Describe the work to suggest invoice lines.');
  }

  const endpoint = context.aiEndpointUrl?.trim() || '';
  if (!endpoint) {
    throw new Error(AI_NOT_CONFIGURED_MESSAGE);
  }
  const endpointProblem = aiEndpointError(endpoint);
  if (endpointProblem) {
    throw new Error(endpointProblem);
  }

  const model = context.aiModel?.trim() || '';
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  const apiKey = context.aiApiKey?.trim() || '';
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_REQUEST_TIMEOUT_MS);
  try {
    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          ...(model ? { model } : {}),
          temperature: 0.2,
          messages: [
            { role: 'system', content: systemPrompt(context) },
            { role: 'user', content: request },
          ],
        }),
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('The AI endpoint took too long to respond (30 seconds).');
      }
      throw new Error('Could not reach the AI endpoint. Check the address and your connection.');
    }

    if (!response.ok) {
      let detail = '';
      try {
        detail = (await response.text()).trim().slice(0, 180);
      } catch {
        detail = '';
      }
      throw new Error(
        detail
          ? `The AI endpoint returned ${response.status}: ${detail}`
          : `The AI endpoint returned ${response.status}.`
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new Error('The AI response was not valid JSON.');
    }
    const content = messageFromContent(payload);
    return acceptLines(rawItems(parseJsonContent(content)), context.currency || 'USD');
  } finally {
    clearTimeout(timer);
  }
}
