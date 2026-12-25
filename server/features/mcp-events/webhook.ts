import type { WebhookSendOutcome } from '@modelcontextprotocol/server/ext/events';
import { nodeWebhookSender } from '@modelcontextprotocol/server/ext/events/node';
import { Webhook } from 'standardwebhooks';

/**
 * MCP Events の webhook の送り方: Standard Webhooks の署名と、受け手の URL へ安全に POST すること。
 * 何をいつ送るかは service.ts が決める。
 */

/**
 * 署名付きのヘッダー（Standard Webhooks）。id は受け手が重複を見分ける鍵で、送り直しても変えない。
 * 鍵を入れ替えている間は前の鍵でも署名し、空白で並べる（受け手はどちらかが合えば通す）。
 */
export function webhookHeaders(
  subscriptionId: string,
  secrets: string[],
  id: string,
  body: string,
): Record<string, string> {
  const now = new Date();
  return {
    'content-type': 'application/json',
    'webhook-id': id,
    'webhook-timestamp': String(Math.floor(now.getTime() / 1000)),
    'webhook-signature': secrets.map((secret) => new Webhook(secret).sign(id, now, body)).join(' '),
    'x-mcp-subscription-id': subscriptionId,
  };
}

const send = nodeWebhookSender();

/**
 * HTTPS で POST する。受け手の URL は MCP クライアントが決めるので、内部のサーバーやクラウドのメタデータ
 * （169.254.169.254）を叩かせないよう、名前を引いた後のアドレスが内部・予約のものなら SDK が繋がない
 * （確かめたアドレスにそのまま繋ぐので、DNS rebinding でも内部に届かない）。
 * 5 秒で諦め、応答の本文は 64 KiB までしか読まない。リダイレクトは追わない
 * （3xx はそのまま返す。追うと確かめていない宛先へ送ることになる）。
 */
export function postWebhook(
  url: string,
  headers: Record<string, string>,
  body: string,
): Promise<WebhookSendOutcome> {
  // trusted は内部のアドレスへの送信を許す印。signal は途中で取りやめるためのもので、取りやめることは無い
  return send({ url, headers, body, trusted: false, signal: new AbortController().signal });
}
