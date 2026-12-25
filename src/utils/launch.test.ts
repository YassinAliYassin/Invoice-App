import { describe, expect, it } from 'vitest';
import { readLaunchRequest } from './launch';

describe('readLaunchRequest', () => {
  it('opens a blank invoice from a home-screen shortcut', () => {
    expect(readLaunchRequest('?create=invoice')).toEqual({
      tab: 'invoices',
      intent: 'new-invoice',
    });
  });

  it('opens a named tab', () => {
    expect(readLaunchRequest('?tab=clients')).toEqual({ tab: 'clients', intent: null });
    expect(readLaunchRequest('?tab=services')).toEqual({ tab: 'services', intent: null });
  });

  it('ignores unknown values', () => {
    expect(readLaunchRequest('?tab=secret')).toBeNull();
    expect(readLaunchRequest('')).toBeNull();
  });
});
