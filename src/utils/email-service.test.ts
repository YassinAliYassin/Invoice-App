import { describe, expect, it } from 'vitest';
import { isEmailConfigured, sendBusinessEmail } from './email-service';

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
