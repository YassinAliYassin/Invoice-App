import { describe, expect, it } from 'vitest';
import { escapeCsvCell, toCsv } from './export';

describe('escapeCsvCell', () => {
  it('leaves ordinary values untouched', () => {
    expect(escapeCsvCell('Acme Ltd')).toBe('Acme Ltd');
    expect(escapeCsvCell(1234.5)).toBe('1234.5');
    expect(escapeCsvCell('')).toBe('');
  });

  it('quotes values containing commas, quotes or newlines', () => {
    expect(escapeCsvCell('Acme, Ltd')).toBe('"Acme, Ltd"');
    expect(escapeCsvCell('He said "hi"')).toBe('"He said ""hi"""');
    expect(escapeCsvCell('line1\nline2')).toBe('"line1\nline2"');
  });

  it('neutralises formulas a spreadsheet would execute', () => {
    // A client name is attacker-controlled in any multi-tenant install.
    expect(escapeCsvCell('=HYPERLINK("http://evil.test","Click")')).toBe(
      '"\'=HYPERLINK(""http://evil.test"",""Click"")"'
    );
    expect(escapeCsvCell('+1+1')).toBe("'+1+1");
    expect(escapeCsvCell('-2+3')).toBe("'-2+3");
    expect(escapeCsvCell('@SUM(A1:A9)')).toBe("'@SUM(A1:A9)");
  });

  it('does not mangle negative numbers into formulas silently', () => {
    // Still prefixed — a leading '-' is a formula trigger — but the value stays
    // legible in the cell rather than executing.
    expect(escapeCsvCell(-15.5)).toBe("'-15.5");
  });
});

describe('toCsv', () => {
  it('emits a header row followed by escaped data rows', () => {
    expect(
      toCsv(
        ['Invoice #', 'Client', 'Total'],
        [
          ['INV-0001', 'Acme, Ltd', 120.5],
          ['INV-0002', '=cmd|calc', 80],
        ]
      )
    ).toBe(
      'Invoice #,Client,Total\n' +
        'INV-0001,"Acme, Ltd",120.5\n' +
        "INV-0002,'=cmd|calc,80"
    );
  });
});
