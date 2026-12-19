import { describe, expect, it } from 'vitest';
import { hashPasswordRecord, passwordMatches, passwordProblem } from './password';

describe('password rules', () => {
  it('requires length, a letter, and a number', () => {
    expect(passwordProblem('short1')).toMatch(/8 characters/);
    expect(passwordProblem('abcdefgh')).toMatch(/letter and a number/);
    expect(passwordProblem('12345678')).toMatch(/letter and a number/);
    expect(passwordProblem('records1')).toBeNull();
  });

  it('hashes with a salt and accepts only the same password', async () => {
    const stored = await hashPasswordRecord('records1', 10_000);
    expect(stored.startsWith('pbkdf2$10000$')).toBe(true);
    expect(stored).not.toContain('records1');
    expect(await passwordMatches('records1', stored)).toBe(true);
    expect(await passwordMatches('records2', stored)).toBe(false);
    const again = await hashPasswordRecord('records1', 10_000);
    expect(again).not.toBe(stored);
  });
});
