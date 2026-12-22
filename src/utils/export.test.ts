import { describe, expect, it } from 'vitest';
import { sanitizeCsvCell } from './export';

describe('sanitizeCsvCell', () => {
  it('neutralizes formula-injection prefixes on strings', () => {
    expect(sanitizeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(sanitizeCsvCell('+1+2')).toBe("'+1+2");
    expect(sanitizeCsvCell('-cmd|calc')).toBe("'-cmd|calc");
    expect(sanitizeCsvCell('@HYPERLINK("x")')).toBe('"\'@HYPERLINK(""x"")"');
    expect(sanitizeCsvCell('  =1+1')).toBe("'  =1+1");
  });

  it('keeps finite numbers intact, including negative values', () => {
    expect(sanitizeCsvCell(42.5)).toBe('42.5');
    expect(sanitizeCsvCell(-12.75)).toBe('-12.75');
    expect(sanitizeCsvCell(Number.NaN)).toBe('');
  });

  it('quotes cells containing commas, quotes, or newlines', () => {
    expect(sanitizeCsvCell('Acme, Ltd')).toBe('"Acme, Ltd"');
    expect(sanitizeCsvCell('He said "hi"')).toBe('"He said ""hi"""');
    expect(sanitizeCsvCell('Line 1\nLine 2')).toBe('"Line 1\nLine 2"');
  });
});
