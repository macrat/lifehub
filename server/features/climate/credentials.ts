import type { SwitchBotCredentials } from './switchbot.ts';

/**
 * SwitchBot のトークンとシークレットを読む。読む所はここだけで、ほかはこの関数を通す。
 * 置き場所（環境変数か、設定画面から入れて DB に置くか）は決まっていないので、今は何も返さない
 * （取得は「未設定」として何もしない。`service.ts` の `refreshClimate`）。置き場所を決めたら、この関数の中だけを変える。
 * 非同期にしてあるのは、DB に置く場合も呼ぶ側を変えずに済ませるため。
 */
export async function readSwitchBotCredentials(): Promise<SwitchBotCredentials | null> {
  return null;
}
