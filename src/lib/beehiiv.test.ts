import { describe, expect, it, vi } from 'vitest';
import { getBeehiivConfig, subscribeSchema, subscribeToBeehiiv } from './beehiiv';

const config = { apiKey: 'test-key', publicationId: 'pub_123' };

describe('subscribeSchema', () => {
  it('normalizes a valid email', () => {
    const r = subscribeSchema.safeParse({ email: '  Fan@Example.com ' });
    expect(r.success && r.data.email).toBe('fan@example.com');
  });
  it('rejects an invalid email', () => {
    expect(subscribeSchema.safeParse({ email: 'not-an-email' }).success).toBe(false);
  });
});

describe('getBeehiivConfig', () => {
  it('returns null when either value is missing', () => {
    expect(getBeehiivConfig({ BEEHIIV_API_KEY: 'k' })).toBeNull();
    expect(getBeehiivConfig({ BEEHIIV_PUBLICATION_ID: 'p' })).toBeNull();
  });
  it('reads both values', () => {
    expect(getBeehiivConfig({ BEEHIIV_API_KEY: 'k', BEEHIIV_PUBLICATION_ID: 'p' })).toEqual({
      apiKey: 'k',
      publicationId: 'p',
    });
  });
});

describe('subscribeToBeehiiv', () => {
  it('posts to the publication subscriptions endpoint with the bearer key', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 201 }));
    const result = await subscribeToBeehiiv({ email: 'fan@example.com', source: 'banner-inline' }, config, fetchMock);

    expect(result).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.beehiiv.com/v2/publications/pub_123/subscriptions');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer test-key');
    expect(JSON.parse(init.body)).toMatchObject({
      email: 'fan@example.com',
      reactivate_existing: false,
      send_welcome_email: true,
      utm_source: 'scsc-website',
      utm_medium: 'banner-inline',
    });
  });

  it('maps a rate limit to 429', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 429 }));
    const result = await subscribeToBeehiiv({ email: 'a@b.co' }, config, fetchMock);
    expect(result).toMatchObject({ ok: false, status: 429 });
  });

  it('maps an auth or server error to 502 without leaking details', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"errors":["bad key"]}', { status: 401 }));
    const result = await subscribeToBeehiiv({ email: 'a@b.co' }, config, fetchMock);
    expect(result).toMatchObject({ ok: false, status: 502 });
  });

  it('handles a network failure', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('offline'));
    const result = await subscribeToBeehiiv({ email: 'a@b.co' }, config, fetchMock);
    expect(result).toMatchObject({ ok: false, status: 502 });
  });
});
