/** 筆記体にするクリスマスの言葉。URL の中は、コピーして開けなくなるので除く */
const CHRISTMAS = /(?<!:\/\/\S*)\b(?:Merry )?(?:Christmas|Xmas)(?: (?:Eve|Day))?\b/gi;

/**
 * メモの本文の表示。クリスマスの言葉だけを数学用の筆記体の文字に置き換える。
 * WHY NOT 筆記体のフォント: 数語の飾りのためにフォントの依存を増やさない。
 * WHY NOT 保存する本文を置き換える: 検索・編集・MCP では普通の文字のまま扱う。
 */
export function memoText(body: string): string {
  return body.replace(CHRISTMAS, (words) => words.replace(/[a-z]/gi, toScript));
}

/**
 * 英字 1 文字を数学用の太字の筆記体（U+1D4D0〜）にする。
 * WHY NOT 太字でない筆記体: B や e などが別のブロックにあり、連続した符号位置で計算できない。
 */
function toScript(letter: string): string {
  const [base, script] = letter < 'a' ? (['A', 0x1d4d0] as const) : (['a', 0x1d4ea] as const);
  return String.fromCodePoint(script + letter.charCodeAt(0) - base.charCodeAt(0));
}
