import { expect, test } from 'vitest';
import { memoText } from '../memo-text.ts';

test.each([
  ['Christmasの買い物', '𝓒𝓱𝓻𝓲𝓼𝓽𝓶𝓪𝓼の買い物'],
  ['明日は Christmas Eve です', '明日は 𝓒𝓱𝓻𝓲𝓼𝓽𝓶𝓪𝓼 𝓔𝓿𝓮 です'],
  ['Merry Christmas! merry xmas', '𝓜𝓮𝓻𝓻𝔂 𝓒𝓱𝓻𝓲𝓼𝓽𝓶𝓪𝓼! 𝓶𝓮𝓻𝓻𝔂 𝔁𝓶𝓪𝓼'],
])('クリスマスの言葉だけを筆記体にする: %s', (body, expected) => {
  expect(memoText(body)).toBe(expected);
});

test.each(['New Year Eve', 'Christmassy', 'https://example.com/christmas'])(
  'ほかの言葉と URL の中は変えない: %s',
  (body) => {
    expect(memoText(body)).toBe(body);
  },
);
