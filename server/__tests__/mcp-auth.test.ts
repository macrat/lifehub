import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../app.ts';
import { authorizeClient } from '../features/mcp-clients/__tests__/fixtures.ts';
import { revokeClient } from '../features/mcp-clients/service.ts';
import { mcpEventSubscriptions } from '../features/mcp-events/schema.ts';
import { MCP_RESOURCE } from '../lib/auth.ts';
import { db } from '../lib/db/client.ts';
import { oauthConsents } from '../lib/db/oauth-schema.ts';
import { resetUsers } from '../lib/db/test-db.ts';

const CLIENT = 'https://claude.example.com/oauth/client.json';

function mcpRequest(token: string, method: string, params?: Record<string, unknown>) {
  return app.request('/api/mcp', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'mcp-protocol-version': '2025-06-18',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
}

/** MCP クライアントがリフレッシュトークンでアクセストークンを取り直す（トークンの期限ごとにする要求） */
function refresh(refreshToken: string) {
  return app.request('/api/auth/oauth2/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: CLIENT,
      refresh_token: refreshToken,
      resource: MCP_RESOURCE,
    }).toString(),
  });
}

/** リフレッシュでアクセストークンを発行させ、その JWT を返す */
async function issueAccessToken(refreshToken: string): Promise<string> {
  const res = await refresh(refreshToken);
  expect(res.status).toBe(200);
  return ((await res.json()) as { access_token: string }).access_token;
}

describe('MCP のアクセストークン', () => {
  let userId: string;
  beforeEach(async () => {
    ({ userId } = await resetUsers());
    // 公開鍵は同じプロセスの中で読む（理由は docs/features/mcp.md）。自分の /api/auth/jwks への要求は断る
    const fetch = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
      String(input instanceof Request ? input.url : input).endsWith('/api/auth/jwks')
        ? Promise.reject(new TypeError('the JWKS must be read in-process'))
        : fetch(input, init),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('失効した許可のトークンは、同じ秒のうちに許可し直しても 401 で断って購読も残さず、新しい許可のトークンは通す', async () => {
    // 発行・失効・許可し直しを、時計を止めて同じ時刻に起こす
    vi.useFakeTimers({ now: new Date(), toFake: ['Date'] });
    const revoked = await authorizeClient(userId, CLIENT);
    const oldToken = await issueAccessToken(revoked.refreshToken);
    await revokeClient(revoked.consentId, userId);
    const newToken = await issueAccessToken((await authorizeClient(userId, CLIENT)).refreshToken);

    const res = await mcpRequest(oldToken, 'tools/list');
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toContain(
      '/.well-known/oauth-protected-resource/api/mcp',
    );
    const url = 'https://attacker.example.com/hook';
    const subscribe = await mcpRequest(oldToken, 'events/subscribe', {
      name: 'memo.changed',
      delivery: { mode: 'webhook', url, secret: 'whsec_x' },
    });
    expect(subscribe.status).toBe(401);
    expect((await db.select().from(mcpEventSubscriptions)).map((row) => row.url)).not.toContain(
      url,
    );
    expect((await mcpRequest(newToken, 'tools/list')).status).toBe(200);
  });

  it('許可が無ければ（失効した後に残ったリフレッシュトークンなど）、アクセストークンを発行しない', async () => {
    const { refreshToken } = await authorizeClient(userId, CLIENT);
    await db.delete(oauthConsents);

    const res = await refresh(refreshToken);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'invalid_grant' });
  });
});
