import { describe, expect, it } from 'vitest';
import {
  applyStockForNewInvoice,
  computeDocumentTotals,
  isValidEmail,
  rateOr,
  roundMoney,
  statusAfterRecordingPayment,
  statusAfterRemovingPayment,
  validateClientFields,
  validateDocumentDraft,
  validatePaymentAmount,
} from './billing';
import { resolveFirebaseConfig } from './firebase-config';

describe('computeDocumentTotals', () => {
  it('rounds line tax to cents', () => {
    const totals = computeDocumentTotals([
      { description: 'A', quantity: 2, price: 10.1, taxRate: 15 },
      { description: 'B', quantity: 1, price: 0.1, taxRate: 0 },
    ]);
    expect(totals.subtotal).toBe(20.3);
    expect(totals.taxAmount).toBe(3.03);
    expect(totals.total).toBe(23.33);
  });

  it('treats non-finite money as zero', () => {
    expect(roundMoney(Number.NaN)).toBe(0);
  });

  it('keeps a zero tax rate instead of substituting the default', () => {
    expect(rateOr(0, 10)).toBe(0);
    expect(rateOr(undefined, 10)).toBe(10);
  });
});

describe('applyStockForNewInvoice', () => {
  const catalog = [
    { id: 'a', sku: 'BOLT', quantity: 10, type: 'product' },
    { id: 'b', sku: 'NUT', quantity: 4, type: 'product' },
    { id: 'c', sku: 'SRV', quantity: 999, type: 'service' },
  ];

  it('deducts every line, including repeated SKUs, in one pass', () => {
    const next = applyStockForNewInvoice(
      catalog,
      [
        { sku: 'BOLT', quantity: 3 },
        { sku: 'NUT', quantity: 1 },
        { sku: 'BOLT', quantity: 2 },
        { sku: 'SRV', quantity: 5 },
      ],
      '2026-12-15T00:00:00.000Z'
    );
    expect(next.find((item) => item.sku === 'BOLT')?.quantity).toBe(5);
    expect(next.find((item) => item.sku === 'NUT')?.quantity).toBe(3);
    expect(next.find((item) => item.sku === 'SRV')?.quantity).toBe(999);
  });

  it('does not drop stock below zero', () => {
    const next = applyStockForNewInvoice(
      catalog,
      [{ sku: 'NUT', quantity: 20 }],
      '2026-12-15T00:00:00.000Z'
    );
    expect(next.find((item) => item.sku === 'NUT')?.quantity).toBe(0);
  });
});

describe('payments', () => {
  it('rejects amounts above the remaining balance', () => {
    expect(validatePaymentAmount(0, 10)).toMatch(/greater than zero/);
    expect(validatePaymentAmount(10.01, 10)).toMatch(/remaining balance/);
    expect(validatePaymentAmount(10, 10)).toBeNull();
  });

  it('marks an invoice paid only when receipts cover the total', () => {
    expect(statusAfterRecordingPayment('sent', 100, 40)).toBe('sent');
    expect(statusAfterRecordingPayment('overdue', 100, 100)).toBe('paid');
  });

  it('keeps paid status when another receipt still covers the invoice', () => {
    expect(statusAfterRemovingPayment('paid', 100, '2026-01-01', 100, '2026-12-15')).toBe(
      'paid'
    );
    expect(statusAfterRemovingPayment('paid', 100, '2026-01-01', 40, '2026-12-15')).toBe(
      'overdue'
    );
    expect(statusAfterRemovingPayment('paid', 100, '2026-12-20', 40, '2026-12-15')).toBe(
      'sent'
    );
  });
});

describe('validation', () => {
  it('requires a real email and a client', () => {
    expect(isValidEmail('a@b')).toBe(false);
    expect(isValidEmail('billing@example.com')).toBe(true);
    expect(validateClientFields({ name: '', email: 'billing@example.com' })).toMatch(/name/i);
    expect(validateClientFields({ name: 'Ada', email: 'not-an-email' })).toMatch(/email/i);
  });

  it('rejects a due date before the issue date and empty lines', () => {
    const result = validateDocumentDraft({
      clientId: 'c1',
      number: 'INV-1',
      numberLabel: 'Invoice number',
      issueDate: '2026-12-15',
      endDate: '2026-12-01',
      endLabel: 'Due date',
      items: [{ description: 'Work', quantity: 1, price: 10, taxRate: 0 }],
    });
    expect(result.error).toMatch(/Due date/);

    const empty = validateDocumentDraft({
      clientId: 'c1',
      number: 'INV-1',
      numberLabel: 'Invoice number',
      issueDate: '2026-12-01',
      endDate: '2026-12-15',
      endLabel: 'Due date',
      items: [{ description: '  ', quantity: 1, price: 10, taxRate: 0 }],
    });
    expect(empty.error).toMatch(/line/);
  });
});

describe('resolveFirebaseConfig', () => {
  it('uses env vars and ignores a placeholder file', () => {
    const config = resolveFirebaseConfig(
      {
        VITE_FIREBASE_API_KEY: 'AIzaSyExampleKeyValue1234567890',
        VITE_FIREBASE_AUTH_DOMAIN: 'demo.firebaseapp.com',
        VITE_FIREBASE_PROJECT_ID: 'demo',
        VITE_FIREBASE_APP_ID: '1:1:web:abc',
      },
      { isPlaceholder: true, apiKey: 'should-not-win' }
    );
    expect(config?.projectId).toBe('demo');
    expect(config?.firestoreDatabaseId).toBe('(default)');
  });

  it('stays in local mode when no usable key is configured', () => {
    expect(
      resolveFirebaseConfig({}, { isPlaceholder: true, apiKey: '', projectId: 'demo' })
    ).toBeNull();
    expect(
      resolveFirebaseConfig({}, { isPlaceholder: false, apiKey: 'placeholder-api-key' })
    ).toBeNull();
  });
});
