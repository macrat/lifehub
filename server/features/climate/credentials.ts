import { env } from '../../lib/env.ts';
import type { SwitchBotCredentials } from './switchbot.ts';

/**
 * SwitchBot のトークンとシークレット（環境変数 `SWITCHBOT_TOKEN`・`SWITCHBOT_SECRET`）。読む所はここだけで、ほかはこれを通す。
 * どちらかが無ければ null（記録は何もしない。本番では起動時に止まる。`server/lib/env.ts` の `PRODUCTION_REQUIRED`）。
 * WHY 環境変数（WHY NOT 設定画面から DB に置く）: SwitchBot へ送る値なのでハッシュにできず、DB に置くと本番の DB を
 * 複製した Preview・開発用のブランチにも広がる。防ぐには本番だけが持つ鍵での暗号化と、入れる画面と API が要る。
 * 環境変数なら、ほかの外部サービスの秘密（Money Forward など）と同じく production にだけ置ける（`infra/vercel.tf`）。
 */
export function readSwitchBotCredentials(): SwitchBotCredentials | null {
  const { SWITCHBOT_TOKEN: token, SWITCHBOT_SECRET: secret } = env;
  return token && secret ? { token, secret } : null;
}
