import { describe, expect, it } from 'vitest';
import { DEFAULT_REMINDER_TEMPLATE } from './billing';
import { generatePaymentReminder, isEmailConfigured, sendBusinessEmail } from './email-service';

describe('generatePaymentReminder', () => {
  const invoice = {
    invoiceNumber: 'INV-0001',
    dueDate: '2020-01-01',
    total: 115,
    subtotal: 100,
    currency: 'USD',
  };

  it('fills the default template without leaving placeholders', () => {
    const draft = generatePaymentReminder({
      invoice,
      clientName: 'Acme',
      businessName: 'Ada Trading',
      template: DEFAULT_REMINDER_TEMPLATE,
    });
    expect(draft.body).toContain('Acme');
    expect(draft.body).toContain('INV-0001');
    expect(draft.body).toContain('Ada Trading');
    expect(draft.body).toContain('2020-01-01');
    expect(draft.body).not.toMatch(/\{[a-zA-Z]+\}/);
  });

  it('replaces balance and days overdue when a template uses them', () => {
    const draft = generatePaymentReminder({
      invoice,
      clientName: 'Acme',
      template: '{balance} is {daysOverdue} days overdue',
    });
    expect(draft.body).not.toContain('{balance}');
    expect(draft.body).not.toContain('{daysOverdue}');
    expect(draft.body).toMatch(/days overdue$/);
  });
});

describe('sendBusinessEmail', () => {
  it('opens the mail app when EmailJS is not configured', async () => {
    const opened: string[] = [];
    const previous = globalThis.window;
    globalThis.window = {
      open: (href?: string | URL) => {
        opened.push(String(href));
        return null;
      },
    } as Window & typeof globalThis;

    try {
      expect(isEmailConfigured()).toBe(false);
      const result = await sendBusinessEmail({
        to: 'client@example.com',
        subject: 'Invoice INV-0001',
        body: 'Amount due',
      });
      expect(result.success).toBe(true);
      expect(result.method).toBe('mailto');
      expect(opened[0]).toContain('mailto:client%40example.com');
      expect(opened[0]).toContain('subject=Invoice%20INV-0001');
    } finally {
      globalThis.window = previous;
    }
  });
});
