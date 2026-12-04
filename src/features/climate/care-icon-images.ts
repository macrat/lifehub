/**
 * 描いたアイコン（MUI の SvgIcon の `<svg>`）を、グラフ（canvas）に描ける画像（SVG の data URL）にする。
 * 世話の線の上端に、記録の一覧・状況のタイルと同じ絵（`CARE_TYPE_ICONS`）を出すために使う。
 * 図形を書き写さずに済むよう、描いた要素から中身だけを取り出し、色を付けた SVG で包み直す。
 * WHY 包み直す: 部品の色は CSS（`fill: currentColor`）で付くが、画像の中には CSS が届かない。
 */
export function iconImage(svg: SVGSVGElement, color: string): string {
  const viewBox = svg.getAttribute('viewBox') ?? '0 0 24 24';
  const markup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="24" height="24" fill="${color}">${svg.innerHTML}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(markup)}`;
}
