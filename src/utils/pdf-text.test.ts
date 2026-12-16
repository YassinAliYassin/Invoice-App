import { describe, expect, it } from 'vitest';
import { PDF_SITE, buildPdfBytes, sanitizePdfText } from './pdf-text';

describe('pdf text', () => {
  it('replaces an em dash so a standard PDF font can draw the line', () => {
    expect(sanitizePdfText('Tax invoice \u2014 due now')).toBe('Tax invoice - due now');
    expect(sanitizePdfText('ZiG \u2013 10')).toBe('ZiG - 10');
  });

  it('writes a branded PDF that does not mention ziminvoice.online', async () => {
    const bytes = await buildPdfBytes({
      title: 'Tax invoice',
      number: 'INV-0008',
      businessName: 'Ada Trading',
      businessLines: ['Harare', 'VAT 123'],
      partyLabel: 'Bill to',
      partyLines: ['Acme Mills'],
      meta: [{ label: 'Due', value: '2026-12-30' }],
      table: {
        headers: ['Description', 'Qty', 'Amount'],
        rows: [['Install \u2014 site', '1', 'USD 115.00']],
      },
      totals: [
        { label: 'VAT 15%', value: 'USD 15.00' },
        { label: 'Total', value: 'USD 115.00' },
      ],
      notes: 'Pay by EcoCash \u2014 reference INV-0008',
      disclaimer: 'Not a ZIMRA fiscal tax invoice.',
    });
    expect(bytes.byteLength).toBeGreaterThan(800);
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).toContain(PDF_SITE);
    expect(text).not.toContain('ziminvoice.online');
    expect(text).toContain('INV-0008');
    expect(text).not.toContain('\u2014');
  });
});
