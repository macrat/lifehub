import type { MarkLineComponentOption } from 'echarts/components';
import { CLIMATE_WINDOW_DAYS, type ClimateReading } from '../../../shared/climate.ts';
import { type ColorMode, hueColor } from '../../../shared/color.ts';
import type { CareLog } from '../../../shared/lemon.ts';
import type { CareType } from '../../../shared/validation/lemon.ts';
import type { ChartWindow } from '../../lib/chart-window.ts';
import { formatMonthDay, formatTime } from '../../lib/date.ts';
import type { ChartOption } from '../../lib/ui/use-echarts.ts';

/**
 * 温湿度の推移のグラフ（レモンの気温・湿度のタイルから開く）の、表示に依らない計算。グラフの部品（`ClimateChart`）は
 * ここで作った値を ECharts に渡して描くだけにする。
 */

const HOUR = 60 * 60 * 1000;

/** 最初に出す期間: 今までの 1 週間 */
export function defaultWindow(now: Date): ChartWindow {
  const end = now.getTime();
  return { start: end - CLIMATE_WINDOW_DAYS * 24 * HOUR, end };
}

/** 期間を時に丸める（グラフの操作の知らせは 1 秒に何十回も来るが、読み足しの判断は時で足りる） */
export function roundWindow({ start, end }: ChartWindow): ChartWindow {
  const hour = (time: number) => Math.floor(time / HOUR) * HOUR;
  return { start: hour(start), end: hour(end) };
}

/** 色相（`shared/color.ts` の line のトーン）。気温は赤、湿度は青 */
const TEMPERATURE_HUE = 25;
const HUMIDITY_HUE = 255;

/** 世話の線の上端に並べるアイコンの大きさ（px） */
const ICON_SIZE = 16;

/** 上のグラフの上に空ける、世話のアイコンの分の余白（px） */
const ICON_SPACE = ICON_SIZE + 12;

/** 縦軸の目盛りの幅（px）。上下のグラフで同じにして、横軸の左端を揃える */
const AXIS_LABEL_WIDTH = 44;

/** 縮めて出せる最も短い期間（1 日） */
const MIN_SPAN = 24 * HOUR;

export type ChartInput = {
  readings: readonly ClimateReading[];
  /** 世話の記録（項目の無い記録は線を引かない） */
  careLogs: readonly CareLog[];
  /** 横軸の範囲 */
  axis: ChartWindow;
  mode: ColorMode;
  /** 世話の線の色（本文より薄い無彩色） */
  lineColor: string;
  /** 項目ごとのアイコンの画像（data URL。`care-icon-images.ts`）。まだ作っていなければ null（アイコンを出さない） */
  icons: Record<CareType, string> | null;
};

/**
 * 上が気温、下が湿度の 2 つのグラフを、すき間なく縦に並べた 1 つのチャートの設定（期間は `useECharts` が添える）。
 * - 上のグラフは横軸の日付を出さず、下のグラフの横軸だけが日付を持つ（2 つが 1 本の時間軸でつながって見える）
 * - 期間の操作（dataZoom）は両方の横軸に効き、押した位置の縦線（axisPointer）も上下で同じ時刻に揃う
 * - 値は記録のある時刻の点だけを並べるので、記録が抜けた区間（取り込みの失敗など）も前後の点を直線でつなぐ
 * - 世話の記録は記録した時刻に縦線を引き、両方のグラフに通す。上端（上のグラフの上）に項目のアイコンを並べる。
 *   線は押しても何も出さない（silent）
 * WHY 1 つのチャートに 2 つの grid（WHY NOT チャートを 2 つ並べて connect）: 期間の操作と押した位置の縦線を 1 つの設定で揃えられ、
 * 上下の横軸の幅もずれない。
 */
export function chartOption({
  readings,
  careLogs,
  axis,
  mode,
  lineColor,
  icons,
}: ChartInput): ChartOption {
  const byTime = new Map(readings.map((r) => [new Date(r.readAt).getTime(), r]));
  const care = careMarks(careLogs, lineColor);
  const xAxis = {
    type: 'time' as const,
    min: axis.start,
    max: axis.end,
  };
  return {
    backgroundColor: 'transparent',
    animation: false,
    aria: { enabled: true },
    grid: [
      { left: AXIS_LABEL_WIDTH, right: 12, top: ICON_SPACE, bottom: '50%' },
      { left: AXIS_LABEL_WIDTH, right: 12, top: '50%', bottom: 28 },
    ],
    dataZoom: [
      // 期間の外の点も残す（filter で落とすと、端にかかった記録の抜けで線が端まで届かない）。縦軸の範囲は `axisRanges` で合わせる
      { type: 'inside', xAxisIndex: [0, 1], filterMode: 'none', minValueSpan: MIN_SPAN },
    ],
    axisPointer: { link: [{ xAxisIndex: 'all' }] },
    tooltip: {
      // 既定でマウスを乗せたとき・押したとき（スマホのタップ）の両方で出る
      trigger: 'axis',
      axisPointer: { type: 'line', lineStyle: { type: 'dashed' } },
      formatter: (params) => {
        const [first] = Array.isArray(params) ? params : [params];
        const [time] = (first?.value ?? []) as [number?];
        const reading = time === undefined ? undefined : byTime.get(time);
        return reading ? tooltipText(reading) : '';
      },
    },
    xAxis: [
      // 上のグラフの横軸は目盛りも線も出さない（下のグラフとつながって見えるように）
      {
        ...xAxis,
        gridIndex: 0,
        axisLine: { show: false },
        axisLabel: { show: false },
        axisTick: { show: false },
      },
      {
        ...xAxis,
        gridIndex: 1,
        axisLabel: {
          formatter: { year: '{M}/{d}', month: '{M}/{d}', day: '{M}/{d}', hour: '{H}:{mm}' },
          hideOverlap: true,
        },
      },
    ],
    yAxis: [
      {
        type: 'value',
        gridIndex: 0,
        scale: true,
        splitNumber: 3,
        // 上下の端は刻みに丸めた値で、きりのよい目盛りとくっつく（19℃ と 18℃ など）うえ、境目では上下のグラフの目盛りが重なるので出さない
        axisLabel: { formatter: '{value}℃', showMinLabel: false, showMaxLabel: false },
      },
      {
        type: 'value',
        gridIndex: 1,
        scale: true,
        splitNumber: 3,
        axisLabel: { formatter: '{value}%', showMinLabel: false, showMaxLabel: false },
      },
    ],
    series: [
      {
        type: 'line',
        name: '気温',
        xAxisIndex: 0,
        yAxisIndex: 0,
        showSymbol: false,
        // 強調の色は ECharts が色を読んで作るが、oklch() は読めず、押した位置の線が消える
        emphasis: { disabled: true },
        color: hueColor(TEMPERATURE_HUE, 'line', mode),
        data: readings.map((r) => [new Date(r.readAt).getTime(), r.temperature]),
        markLine: {
          ...care,
          label: icons
            ? { position: 'end', formatter: ({ name }) => iconTokens(name), rich: richIcons(icons) }
            : { show: false },
        },
      },
      {
        type: 'line',
        name: '湿度',
        xAxisIndex: 1,
        yAxisIndex: 1,
        showSymbol: false,
        emphasis: { disabled: true },
        color: hueColor(HUMIDITY_HUE, 'line', mode),
        data: readings.map((r) => [new Date(r.readAt).getTime(), r.humidity]),
        markLine: { ...care, label: { show: false } },
      },
    ],
  };
}

/** 世話の記録の縦線（上下のグラフで共通。name は項目を空白で区切って並べたもの） */
function careMarks(careLogs: readonly CareLog[], color: string): MarkLineComponentOption {
  return {
    silent: true,
    symbol: 'none',
    lineStyle: { color, type: 'solid', width: 1 },
    emphasis: { disabled: true },
    data: careLogs
      .filter((log) => log.careTypes.length > 0)
      .map((log) => ({ xAxis: new Date(log.doneAt).getTime(), name: log.careTypes.join(' ') })),
  };
}

/** 縦線の上端のラベル: 項目ごとのアイコンを横に並べる（`{mist|}{water|}`） */
function iconTokens(name: string | undefined): string {
  return (name ?? '')
    .split(' ')
    .filter(Boolean)
    .map((type) => `{${type}|}`)
    .join('');
}

/** ラベルの項目ごとの書式: 中身の無い枠に、アイコンの画像を背景として描く */
function richIcons(icons: Record<CareType, string>) {
  return Object.fromEntries(
    Object.entries(icons).map(([type, image]) => [
      type,
      { width: ICON_SIZE, height: ICON_SIZE, backgroundColor: { image } },
    ]),
  );
}

/** 縦軸の範囲を丸める刻み（気温は 1℃、湿度は 5%） */
const TEMPERATURE_STEP = 1;
const HUMIDITY_STEP = 5;

/**
 * 縦軸の範囲を、出している期間の値に合わせる（`useECharts` の overlay。系列は送り直さない）。
 * 期間の中の最小と最大から刻みの半分だけ外へ広げ、刻みの倍数に外へ丸める。期間に値が無ければ読んだ値すべての範囲（ECharts の既定）。
 * WHY 半分広げる: 丸めるだけだと、値がちょうど刻みの上にあるときに線がグラフの上端・下端に接する。半分広げれば、上下に
 * いつも刻みの半分以上の余白ができる（WHY NOT 1 刻み広げる: 余白が刻みの 1〜2 倍になり、線の振れが小さく見える）。
 * WHY 自分で求める（WHY NOT dataZoom の filter に任せる）: filter は期間の外の点を落とすので、端にかかった記録の抜けで
 * 線が端まで届かなくなる（`chartOption` の dataZoom）。
 */
export function axisRanges(readings: readonly ClimateReading[], { start, end }: ChartWindow) {
  const visible = readings.filter((r) => {
    const time = new Date(r.readAt).getTime();
    return time >= start && time <= end;
  });
  const range = (values: number[], step: number) =>
    values.length === 0
      ? { min: 'dataMin' as const, max: 'dataMax' as const }
      : {
          min: Math.floor((Math.min(...values) - step / 2) / step) * step,
          max: Math.ceil((Math.max(...values) + step / 2) / step) * step,
        };
  return {
    yAxis: [
      range(
        visible.map((r) => r.temperature),
        TEMPERATURE_STEP,
      ),
      range(
        visible.map((r) => r.humidity),
        HUMIDITY_STEP,
      ),
    ],
  } satisfies ChartOption;
}

/** 押した時刻と、そのときの気温・湿度（「12/3 04:00」「気温 9.4℃」「湿度 44%」） */
export function tooltipText(reading: ClimateReading): string {
  const at = new Date(reading.readAt);
  return [
    `${formatMonthDay(at)} ${formatTime(at)}`,
    `気温 ${reading.temperature.toFixed(1)}℃`,
    `湿度 ${reading.humidity}%`,
  ].join('<br>');
}
