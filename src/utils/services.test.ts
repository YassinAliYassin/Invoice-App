import { describe, expect, it } from 'vitest';
import {
  buildDocumentPrefill,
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
    expect(prefillNotes(draft, false)).toContain('Suggested customer: Tariro Moyo');
    expect(matchClientIdByName([{ id: 'c1', name: 'Tariro Moyo' }], 'tariro moyo')).toBe('c1');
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
