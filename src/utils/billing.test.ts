import { describe, expect, it } from 'vitest';
import {
  addRepeatInterval,
  applyStockDeltaForInvoice,
  applyStockForNewInvoice,
  buildPaymentLink,
  buildShareSummary,
  isOverdueBalance,
  outstandingBalance,
  reminderAgeLabel,
  reminderOnCooldown,
  renderReminderTemplate,
  computeDocumentTotals,
  dueDateFromTerms,
  dueRepeatDates,
  isValidEmail,
  lineAmounts,
  nextFreeNumber,
  rateOr,
  repeatBatchDecision,
  paymentLinkTemplateError,
  roundMoney,
  seriesAfterUse,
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

describe('discounts, VAT, numbering, and repeats', () => {
  it('takes a line discount off before VAT and can turn VAT off', () => {
    const withVat = computeDocumentTotals(
      [{ description: 'Work', quantity: 2, price: 100, taxRate: 15, discountPercent: 10 }],
      { vatEnabled: true }
    );
    expect(withVat.subtotal).toBe(180);
    expect(withVat.discountAmount).toBe(20);
    expect(withVat.taxAmount).toBe(27);
    expect(withVat.total).toBe(207);
    expect(withVat.vatBreakdown).toEqual([{ rate: 15, taxable: 180, tax: 27 }]);

    const noVat = computeDocumentTotals(
      [{ description: 'Work', quantity: 2, price: 100, taxRate: 15, discountPercent: 10 }],
      { vatEnabled: false }
    );
    expect(noVat.taxAmount).toBe(0);
    expect(noVat.total).toBe(180);
    expect(noVat.vatBreakdown).toEqual([]);
  });

  it('groups more than one VAT rate and allows a credit quantity', () => {
    const totals = computeDocumentTotals([
      { description: 'Standard', quantity: 1, price: 100, taxRate: 15 },
      { description: 'Zero rated', quantity: 1, price: 40, taxRate: 0 },
      { description: 'Credit', quantity: -1, price: 20, taxRate: 15 },
    ]);
    expect(totals.vatBreakdown).toEqual([
      { rate: 0, taxable: 40, tax: 0 },
      { rate: 15, taxable: 80, tax: 12 },
    ]);
    expect(totals.total).toBe(132);
  });

  it('returns stock when a new invoice credits a product', () => {
    const next = applyStockForNewInvoice(
      [{ id: 'a', sku: 'BOLT', quantity: 4, type: 'product' }],
      [{ sku: 'BOLT', quantity: -2 }],
      '2026-12-15T00:00:00.000Z'
    );
    expect(next[0].quantity).toBe(6);
  });

  it('skips numbers already used and advances the series', () => {
    const allocated = nextFreeNumber('INV-', 1, ['INV-0001', 'inv-0002']);
    expect(allocated).toEqual({ number: 'INV-0003', next: 4 });
    expect(seriesAfterUse('INV-', 3, 'INV-0003')).toBe(4);
    expect(seriesAfterUse('INV-', 3, 'CUSTOM')).toBe(3);
  });

  it('sets a due date from payment terms and catches up a monthly repeat', () => {
    expect(dueDateFromTerms('2026-01-01', 14)).toBe('2026-01-15');
    const plan = dueRepeatDates(
      { interval: 'monthly', nextDate: '2026-01-01', active: true },
      '2026-03-15',
      3
    );
    expect(plan.dates).toEqual(['2026-01-01', '2026-02-01', '2026-03-01']);
    expect(plan.nextDate).toBe('2026-04-01');
  });

  it('makes printed line totals add up to the document total', () => {
    const items = [
      { description: 'A', quantity: 1, price: 0.05, taxRate: 10 },
      { description: 'B', quantity: 1, price: 0.05, taxRate: 10 },
      { description: 'C', quantity: 1, price: 0.05, taxRate: 10 },
    ];
    const totals = computeDocumentTotals(items);
    const lineSum = items.reduce((sum, item) => sum + lineAmounts(item).total, 0);
    expect(roundMoney(lineSum)).toBe(totals.total);
    expect(totals.total).toBe(0.18);
  });

  it('keeps a month-end repeat on the last valid day', () => {
    expect(addRepeatInterval('2026-01-31', 'monthly', 31)).toBe('2026-02-28');
    expect(addRepeatInterval('2026-02-28', 'monthly', 31)).toBe('2026-03-31');
    expect(addRepeatInterval('2024-01-31', 'monthly', 31)).toBe('2024-02-29');
    const plan = dueRepeatDates(
      { interval: 'monthly', nextDate: '2026-01-31', active: true },
      '2026-04-15',
      3,
      31
    );
    expect(plan.dates).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
    expect(plan.nextDate).toBe('2026-04-30');
  });

  it('starts a new repeat batch on a later day instead of blocking the session', () => {
    const first = repeatBatchDecision(undefined, '2026-01-01', '2026-03-01');
    expect(first.allow).toBe(true);
    const full = repeatBatchDecision({ count: 3, day: '2026-03-01' }, '2026-04-01', '2026-03-01');
    expect(full.allow).toBe(false);
    const nextDay = repeatBatchDecision(full.next, '2026-03-02', '2026-03-02');
    expect(nextDay.allow).toBe(true);
    expect(nextDay.next.count).toBe(1);
  });

  it('builds a share summary without a hosted link', () => {
    const text = buildShareSummary({
      kind: 'Invoice',
      number: 'INV-0008',
      businessName: 'Ada Trading',
      clientName: 'Acme',
      currency: 'ZAR',
      total: 115,
      dateLabel: 'Due',
      dateValue: '2026-12-30',
      paymentInstructions: 'FNB 123',
    });
    expect(text).toContain('INV-0008');
    expect(text).toContain('ZAR 115.00');
    expect(text).toContain('FNB 123');
    expect(text).not.toMatch(/https?:\/\//);
  });

  it('adds an optional payment link to the share summary', () => {
    const text = buildShareSummary({
      kind: 'Invoice',
      number: 'INV-0008',
      businessName: 'Ada Trading',
      clientName: 'Acme',
      currency: 'ZAR',
      total: 115,
      dateLabel: 'Due',
      dateValue: '2026-12-30',
      paymentLink: 'https://pay.example.com/checkout?ref=INV-0008',
    });
    expect(text).toContain('Pay online: https://pay.example.com/checkout?ref=INV-0008');
  });
});

describe('buildPaymentLink', () => {
  const template =
    'https://pay.example.com/checkout?amount={amount}&currency={currency}&ref={invoice}&email={email}&name={client}';
  const fields = {
    amount: 115.5,
    currency: 'USD',
    invoiceNumber: 'INV-0008',
    clientEmail: 'a@b.com',
    clientName: 'Ada & Co',
  };

  it('substitutes tokens and URL-encodes each value', () => {
    const link = buildPaymentLink(template, fields);
    expect(link).toBe(
      'https://pay.example.com/checkout?amount=115.50&currency=USD&ref=INV-0008&email=a%40b.com&name=Ada%20%26%20Co'
    );
    const parsed = new URL(link || '');
    expect(parsed.searchParams.get('name')).toBe('Ada & Co');
    expect(parsed.searchParams.get('email')).toBe('a@b.com');
  });

  it('uses the currency fraction digits for the amount', () => {
    const yen = buildPaymentLink('https://pay.example.com/?amount={amount}', {
      ...fields,
      amount: 100.6,
      currency: 'JPY',
    });
    expect(yen).toBe('https://pay.example.com/?amount=101');
  });

  it('keeps a valid https URL that does not use tokens', () => {
    expect(buildPaymentLink('https://pay.example.com/pay', fields)).toBe(
      'https://pay.example.com/pay'
    );
  });

  it('rejects http and other non-https URLs', () => {
    expect(buildPaymentLink(template.replace('https://', 'http://'), fields)).toBeNull();
    expect(buildPaymentLink('javascript:alert(1)', fields)).toBeNull();
    expect(paymentLinkTemplateError('http://pay.example.com/{amount}')).toBe(
      'Online payment link must be an https URL.'
    );
    expect(paymentLinkTemplateError('')).toBeNull();
    expect(paymentLinkTemplateError(template)).toBeNull();
  });

  it('returns null when the template or a token value is missing', () => {
    expect(buildPaymentLink(undefined, fields)).toBeNull();
    expect(buildPaymentLink('   ', fields)).toBeNull();
    expect(buildPaymentLink(template, { ...fields, invoiceNumber: '  ' })).toBeNull();
    expect(buildPaymentLink(template, { ...fields, currency: '' })).toBeNull();
    expect(buildPaymentLink('https://pay.example.com/{notAToken}', fields)).toBeNull();
  });

  it('returns null for a zero or negative amount', () => {
    expect(buildPaymentLink(template, { ...fields, amount: 0 })).toBeNull();
    expect(buildPaymentLink(template, { ...fields, amount: -10 })).toBeNull();
    expect(buildPaymentLink(template, { ...fields, amount: Number.NaN })).toBeNull();
    expect(buildPaymentLink(template, { ...fields, amount: 0.001 })).toBeNull();
  });
});

describe('renderReminderTemplate', () => {
  const now = new Date('2026-12-15T12:00:00.000Z');

  it('fills client, invoice, balance, due date, days overdue, and the payment link', () => {
    const text = renderReminderTemplate({
      template:
        'Hello {clientName}, {invoiceNumber} balance {balance} due {dueDate} ({daysOverdue} days). Pay: {paymentLink}. — {businessName}',
      clientName: 'Acme Mills',
      invoiceNumber: 'INV-0002',
      balance: 115.5,
      currency: 'USD',
      dueDate: '2026-01-01',
      daysOverdue: 14.8,
      paymentLink: 'https://pay.example.com/x',
      businessName: 'Ada Trading',
    });
    expect(text).toBe(
      'Hello Acme Mills, INV-0002 balance USD 115.50 due 2026-01-01 (14 days). Pay: https://pay.example.com/x. — Ada Trading'
    );
  });

  it('maps the existing totalAmount token to the outstanding balance', () => {
    const text = renderReminderTemplate({
      template: 'Invoice {invoiceNumber} for {totalAmount} remains outstanding.\n{businessName}',
      clientName: 'Acme',
      invoiceNumber: 'INV-1',
      balance: 100.6,
      currency: 'JPY',
      dueDate: '2026-01-01',
      daysOverdue: 3,
      businessName: 'Ada',
    });
    expect(text).toContain('JPY 101');
    expect(text).toContain('Due date: 2026-01-01');
    expect(text).toContain('Days overdue: 3');
    expect(text).not.toContain('{totalAmount}');
    expect(text).not.toContain('Pay online:');
  });

  it('appends the payment link when the template has no paymentLink token', () => {
    const link = buildPaymentLink(
      'https://pay.example.com/?amount={amount}&ref={invoice}',
      {
        amount: 50,
        currency: 'USD',
        invoiceNumber: 'INV-9',
        clientEmail: 'a@b.com',
        clientName: 'Ada & Co',
      }
    );
    const text = renderReminderTemplate({
      template: 'Dear {clientName}, invoice {invoiceNumber} is overdue.',
      clientName: 'Ada & Co',
      invoiceNumber: 'INV-9',
      balance: 50,
      currency: 'USD',
      dueDate: '2026-12-01',
      daysOverdue: 14,
      paymentLink: link,
    });
    expect(text).toContain('Dear Ada & Co, invoice INV-9 is overdue.');
    expect(text).toContain('Due date: 2026-12-01');
    expect(text).toContain('Days overdue: 14');
    expect(text).toContain('Pay online: https://pay.example.com/?amount=50.00&ref=INV-9');
    expect(text.match(/Pay online:/g)).toHaveLength(1);
  });

  it('does not append a second link when the template already includes one', () => {
    const text = renderReminderTemplate({
      template: 'Pay online: {paymentLink}',
      clientName: 'Acme',
      invoiceNumber: 'INV-1',
      balance: 10,
      currency: 'USD',
      dueDate: '2026-12-01',
      daysOverdue: 1,
      paymentLink: 'https://pay.example.com/once',
    });
    expect(text).toBe(
      'Pay online: https://pay.example.com/once\n\nDue date: 2026-12-01\nDays overdue: 1'
    );
  });

  it('uses a complete fallback when the template is missing', () => {
    const text = renderReminderTemplate({
      template: '   ',
      clientName: 'Acme',
      invoiceNumber: 'INV-1',
      balance: 10,
      currency: 'ZAR',
      dueDate: '2026-12-01',
      daysOverdue: -4,
      businessName: 'Ada',
      paymentLink: 'https://pay.example.com/z',
    });
    expect(text).toContain('Dear Acme,');
    expect(text).toContain('INV-1');
    expect(text).toContain('ZAR 10.00');
    expect(text).toContain('2026-12-01');
    expect(text).toContain('Days overdue: 0');
    expect(text).toContain('Pay online: https://pay.example.com/z');
    expect(text).not.toMatch(/\{[a-zA-Z]+\}/);
  });

  it('skips a reminder from the last 3 days unless the age label shows it is older', () => {
    expect(reminderOnCooldown('2026-12-15T08:00:00.000Z', now)).toBe(true);
    expect(reminderOnCooldown('2026-12-13T12:00:00.000Z', now)).toBe(true);
    expect(reminderOnCooldown('2026-12-12T12:00:00.000Z', now)).toBe(false);
    expect(reminderOnCooldown(undefined, now)).toBe(false);
    expect(reminderOnCooldown('not-a-date', now)).toBe(false);
    expect(reminderAgeLabel('2026-12-15T08:00:00.000Z', now)).toBe('Reminded today');
    expect(reminderAgeLabel('2026-12-14T12:00:00.000Z', now)).toBe('Reminded 1 day ago');
    expect(reminderAgeLabel('2026-12-10T12:00:00.000Z', now)).toBe('Reminded 5 days ago');
    expect(reminderAgeLabel(undefined, now)).toBeNull();
  });

  it('selects overdue invoices that still have a balance', () => {
    expect(
      isOverdueBalance({ status: 'sent', dueDate: '2026-12-01', balance: 10, today: '2026-12-15' })
    ).toBe(true);
    expect(
      isOverdueBalance({ status: 'overdue', dueDate: '2026-12-01', balance: 10, today: '2026-12-15' })
    ).toBe(true);
    expect(
      isOverdueBalance({ status: 'paid', dueDate: '2026-12-01', balance: 10, today: '2026-12-15' })
    ).toBe(false);
    expect(
      isOverdueBalance({ status: 'sent', dueDate: '2026-12-15', balance: 10, today: '2026-12-15' })
    ).toBe(false);
    expect(
      isOverdueBalance({ status: 'sent', dueDate: '2026-12-01', balance: 0, today: '2026-12-15' })
    ).toBe(false);
    expect(
      isOverdueBalance({ status: 'draft', dueDate: '2026-12-01', balance: 10, today: '2026-12-15' })
    ).toBe(false);
  });

  it('rounds an outstanding balance to the invoice currency', () => {
    expect(outstandingBalance(10.126, 0, 'USD')).toBe(10.13);
    expect(outstandingBalance(100.6, 0, 'JPY')).toBe(101);
    expect(outstandingBalance(5.005, 0, 'BHD')).toBe(5.005);
    expect(outstandingBalance(20, 4.5, 'USD')).toBe(15.5);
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

describe('applyStockDeltaForInvoice', () => {
  const baseStock = [
    { id: 'p1', sku: 'BOLT-1', quantity: 10, type: 'product' as const, updatedAt: 't0' },
    { id: 's1', sku: 'SVC-1', quantity: 0, type: 'service' as const, updatedAt: 't0' },
  ];

  it('deducts only the increase and restores decreases when editing an invoice', () => {
    const afterIncrease = applyStockDeltaForInvoice(
      baseStock,
      [{ sku: 'BOLT-1', quantity: 3 }, { sku: 'SVC-1', quantity: 2 }],
      [{ sku: 'BOLT-1', quantity: 5 }, { sku: 'SVC-1', quantity: 4 }],
      't1'
    );
    expect(afterIncrease[0].quantity).toBe(8);
    expect(afterIncrease[0].updatedAt).toBe('t1');
    expect(afterIncrease[1].quantity).toBe(0);

    const afterDecrease = applyStockDeltaForInvoice(
      afterIncrease,
      [{ sku: 'BOLT-1', quantity: 5 }],
      [{ sku: 'BOLT-1', quantity: 2 }],
      't2'
    );
    expect(afterDecrease[0].quantity).toBe(11);
    expect(afterDecrease[0].updatedAt).toBe('t2');
  });

  it('restores stock when deleting an invoice and returns the original array on no-op', () => {
    const restored = applyStockDeltaForInvoice(
      baseStock,
      [{ sku: 'BOLT-1', quantity: 4 }],
      [],
      't3'
    );
    expect(restored[0].quantity).toBe(14);

    const unchanged = applyStockDeltaForInvoice(
      baseStock,
      [{ sku: 'BOLT-1', quantity: 2 }],
      [{ sku: 'BOLT-1', quantity: 2 }],
      't4'
    );
    expect(unchanged).toBe(baseStock);
  });
});
