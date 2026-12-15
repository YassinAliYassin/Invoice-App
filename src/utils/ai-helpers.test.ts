import { afterEach, describe, expect, it, vi } from 'vitest';
import { AI_NOT_CONFIGURED_MESSAGE, aiEndpointError, suggestInvoiceItems } from './ai-helpers';

const endpoint = 'https://api.example.com/v1/chat/completions';

function completion(content: string, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () => ({ choices: [{ message: { content } }] }),
    text: async () => (ok ? '' : content),
  } as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('suggestInvoiceItems', () => {
  it('posts chat completions and rounds the price', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      completion(
        JSON.stringify({
          items: [{ description: 'Logo design', quantity: 1, price: 10.126, taxRate: 15 }],
        })
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const items = await suggestInvoiceItems('Design a logo', {
      aiEndpointUrl: endpoint,
      aiApiKey: 'secret-key',
      aiModel: '',
      currency: 'USD',
      businessName: 'Ada Trading',
      defaultTaxRate: 15,
    });

    expect(items).toEqual([{ description: 'Logo design', quantity: 1, price: 10.13, taxRate: 15 }]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(endpoint);
    expect(init?.method).toBe('POST');
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer secret-key');
    const body = JSON.parse(String(init?.body));
    expect(body.model).toBeUndefined();
    expect(body.messages[0].content).toContain('USD');
    expect(body.messages[0].content).toContain('Ada Trading');
    expect(body.messages[1].content).toBe('Design a logo');
  });

  it('sends the model when one is configured', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      completion(
        JSON.stringify({
          items: [{ description: 'Consulting', quantity: '2', price: '40', taxRate: '0' }],
        })
      )
    );
    vi.stubGlobal('fetch', fetchMock);
    const items = await suggestInvoiceItems('Two hours', {
      aiEndpointUrl: endpoint,
      aiModel: 'gpt-4o-mini',
      currency: 'JPY',
    });
    expect(items[0]).toMatchObject({ description: 'Consulting', quantity: 2, price: 40, taxRate: 0 });
    const sent = fetchMock.mock.calls[0]?.[1];
    const body = JSON.parse(String(sent?.body));
    expect(body.model).toBe('gpt-4o-mini');
  });

  it('reads JSON wrapped in a code fence and extra text', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        completion(
          'Here you go:\n```json\n{"items":[{"description":"Poster","quantity":1,"price":25,"taxRate":5}]}\n```\nThanks'
        )
      )
    );
    const items = await suggestInvoiceItems('A poster', { aiEndpointUrl: endpoint, currency: 'USD' });
    expect(items).toEqual([{ description: 'Poster', quantity: 1, price: 25, taxRate: 5 }]);
  });

  it('rejects malformed JSON', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => completion('not json at all')));
    await expect(suggestInvoiceItems('Anything', { aiEndpointUrl: endpoint })).rejects.toThrow(
      /not valid JSON/
    );
  });

  it('rejects a negative quantity, a negative price, and a bad tax rate', async () => {
    const respond = (item: Record<string, unknown>) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => completion(JSON.stringify({ items: [item] })))
      );
    };
    const base = { description: 'Work', quantity: 1, price: 10, taxRate: 15 };
    respond({ ...base, quantity: -1 });
    await expect(suggestInvoiceItems('Work', { aiEndpointUrl: endpoint })).rejects.toThrow(
      /quantity greater than zero/
    );
    respond({ ...base, price: -5 });
    await expect(suggestInvoiceItems('Work', { aiEndpointUrl: endpoint })).rejects.toThrow(
      /price of zero or greater/
    );
    respond({ ...base, taxRate: 140 });
    await expect(suggestInvoiceItems('Work', { aiEndpointUrl: endpoint })).rejects.toThrow(
      /tax rate between 0 and 100/
    );
  });

  it('reports an HTTP error and does not use the body as lines', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => completion('invalid key', false, 401)));
    await expect(suggestInvoiceItems('Work', { aiEndpointUrl: endpoint })).rejects.toThrow(
      /returned 401: invalid key/
    );
  });

  it('times out after 30 seconds', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const error = new Error('aborted');
            error.name = 'AbortError';
            reject(error);
          });
        });
      })
    );
    const pending = suggestInvoiceItems('A long job', { aiEndpointUrl: endpoint });
    const assertion = expect(pending).rejects.toThrow(/30 seconds/);
    await vi.advanceTimersByTimeAsync(30_000);
    await assertion;
  });

  it('does not call the network when no endpoint is configured', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(suggestInvoiceItems('Work', {})).rejects.toThrow(AI_NOT_CONFIGURED_MESSAGE);
    await expect(suggestInvoiceItems('Work', { aiEndpointUrl: '   ' })).rejects.toThrow(
      AI_NOT_CONFIGURED_MESSAGE
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(aiEndpointError('http://api.example.com/v1')).toBe('AI endpoint must be an https URL.');
    expect(aiEndpointError('')).toBeNull();
    await expect(
      suggestInvoiceItems('Work', { aiEndpointUrl: 'http://api.example.com/v1' })
    ).rejects.toThrow(/https URL/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
