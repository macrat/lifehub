import { describe, expect, it } from 'vitest';
import { postWebhook } from '../webhook.ts';

describe('postWebhook', () => {
  it.each([
    'https://127.0.0.1/',
    'https://[::1]/',
    'https://10.0.0.1/',
    'https://169.254.169.254/latest/meta-data/',
    'http://example.com/',
  ])('内部のアドレスと HTTPS でない URL へは送らない: %s', async (url) => {
    expect(await postWebhook(url, {}, '{}')).toEqual({ error: 'connection_refused' });
  });
});
