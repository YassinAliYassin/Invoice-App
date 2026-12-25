import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildDocumentPrefill,
  formatCardMoneyNote,
  isServicesPath,
  matchClientIdByName,
  parseNumericAmount,
  prefillLineDescription,
  prefillNotes,
  publicPayloadLeaksPrivate,
} from './services';

describe('services helpers', () => {
  it('recognises the public services path', () => {
    expect(isServicesPath('/services')).toBe(true);
    expect(isServicesPath('/services/')).toBe(true);
    expect(isServicesPath('/')).toBe(false);
    expect(isServicesPath('/settings')).toBe(false);
  });

  it('builds a quote or invoice draft without saving it', () => {
    const draft = buildDocumentPrefill({
      kind: 'quote',
      counterpartyName: 'Tariro Moyo',
      title: 'Rewire a kitchen',
      description: 'Replace old sockets and certify the board.',
      currency: 'zwg',
      amount: 'USD 180.50',
    });
    expect(draft).toEqual({
      kind: 'quote',
      counterpartyName: 'Tariro Moyo',
      title: 'Rewire a kitchen',
      description: 'Replace old sockets and certify the board.',
      currency: 'ZWG',
      amount: 180.5,
    });
    expect(prefillLineDescription(draft)).toContain('Rewire a kitchen');
    expect(prefillNotes(draft, false)).toBe(
      'From Services: Rewire a kitchen. Suggested customer: Tariro Moyo. Add them under Customers if needed.'
    );
    expect(prefillNotes(draft, true)).toBe('From Services: Rewire a kitchen.');
    expect(matchClientIdByName([{ id: 'c1', name: 'Tariro Moyo' }], 'tariro moyo')).toBe('c1');
  });

  it('does not repeat a currency code already present in a rate or budget note', () => {
    expect(formatCardMoneyNote('From USD 40', 'USD')).toBe('From USD 40');
    expect(formatCardMoneyNote('Around usd 200', 'USD')).toBe('Around usd 200');
    expect(formatCardMoneyNote('From 40 a call-out', 'USD')).toBe('From 40 a call-out · USD');
    expect(formatCardMoneyNote('', 'ZWG')).toBe('ZWG');
    expect(formatCardMoneyNote('Call for a quote', '')).toBe('Call for a quote');
  });

  it('keeps new listing and request contact emails blank instead of the login email', () => {
    const source = readFileSync('src/components/ServicesModule.tsx', 'utf8');
    expect(source).not.toMatch(/contact_email:\s*user\?\.email/);
    expect(source).not.toMatch(/contact_email:\s*user\.email/);
    expect(source).toContain("contact_email: ''");
    expect(source).toContain('Optional. Leave blank unless you want signed-in users to see this email.');
    expect(source).toContain('services-search');
    expect(readFileSync('src/index.css', 'utf8')).toContain('.input-modern.services-search');
  });

  it('reads a numeric amount from a rate note when one is present', () => {
    expect(parseNumericAmount('From 40 a call-out')).toBe(40);
    expect(parseNumericAmount('call for a quote')).toBeNull();
  });

  it('flags a public payload that still contains private contact fields', () => {
    expect(publicPayloadLeaksPrivate({ listings: [{ title: 'Plumbing', owner_name: 'Ada' }] })).toBe(false);
    expect(publicPayloadLeaksPrivate({ listings: [{ contact_email: 'ada@example.com' }] })).toBe(true);
    expect(publicPayloadLeaksPrivate({ email: 'login@example.com' })).toBe(true);
  });
});
