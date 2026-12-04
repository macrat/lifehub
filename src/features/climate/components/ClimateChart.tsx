import Box from '@mui/material/Box';
import { useTheme } from '@mui/material/styles';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ClimateReading } from '../../../../shared/climate.ts';
import type { CareLog } from '../../../../shared/lemon.ts';
import { CARE_TYPES, type CareType } from '../../../../shared/validation/lemon.ts';
import type { ChartWindow } from '../../../lib/chart-window.ts';
import { useColorMode } from '../../../lib/theme.ts';
import { useECharts } from '../../../lib/ui/use-echarts.ts';
import { CARE_TYPE_ICONS } from '../../lemon/care-type-icons.tsx';
import { iconImage } from '../care-icon-images.ts';
import { axisRanges, chartOption } from '../climate-chart.ts';

type Props = {
  readings: readonly ClimateReading[];
  careLogs: readonly CareLog[];
  /** 横軸の範囲 */
  axis: ChartWindow;
  /** 出している期間 */
  window: ChartWindow;
  /** 操作で出している期間が変わったとき */
  onWindowChange: (window: ChartWindow) => void;
};

/**
 * 温湿度の推移のグラフ（ECharts）。上が気温、下が湿度で、世話の記録の縦線が両方を通る（設定は `climate-chart.ts`）。
 * - ドラッグで前後へ動かし、ピンチ・ホイールで期間を拡大縮小する（dataZoom の inside。`useECharts`）
 * - 縦軸は出している期間の値に合わせる（`axisRanges`）
 * - グラフのどこかを押す・マウスを乗せると、点線の縦線と、その時刻の気温・湿度が出る
 * 世話の線の上端のアイコンは、項目のアイコンを見えない所に描いて画像にしたもの（`iconImage`）。
 * WHY NOT アイコンを HTML で線の上に重ねる: 期間を動かすたびに位置を測り直して描き直すことになる。
 */
export function ClimateChart({ readings, careLogs, axis, window, onWindowChange }: Props) {
  const mode = useColorMode();
  const theme = useTheme();
  const lineColor = theme.palette.text.disabled;
  const iconColor = theme.palette.text.secondary;
  const iconsRef = useRef<HTMLDivElement>(null);
  const [icons, setIcons] = useState<Record<CareType, string> | null>(null);
  useLayoutEffect(() => {
    const svgs = iconsRef.current?.querySelectorAll('svg') ?? [];
    setIcons(
      Object.fromEntries(
        CARE_TYPES.map((type, i) => [type, svgs[i] ? iconImage(svgs[i], iconColor) : '']),
      ) as Record<CareType, string>,
    );
  }, [iconColor]);
  const option = useMemo(
    () => chartOption({ readings, careLogs, axis, mode, lineColor, icons }),
    [readings, careLogs, axis, mode, lineColor, icons],
  );
  // 縦軸の範囲は刻みに丸めた値なので、期間を動かしてもほとんど変わらない。値が変わったときだけ当て直す
  // （範囲を当てると ECharts は描き直すので、操作のたびに当てると動かしている間の描き直しが倍になる）
  const [{ min: tMin, max: tMax }, { min: hMin, max: hMax }] = axisRanges(readings, window);
  const ranges = useMemo(
    () => ({
      yAxis: [
        { min: tMin, max: tMax },
        { min: hMin, max: hMax },
      ],
    }),
    [tMin, tMax, hMin, hMax],
  );
  const ref = useECharts(mode, option, window, onWindowChange, ranges);
  return (
    <>
      <Box ref={iconsRef} sx={{ display: 'none' }} aria-hidden>
        {CARE_TYPES.map((type) => {
          const Icon = CARE_TYPE_ICONS[type];
          return <Icon key={type} />;
        })}
      </Box>
      <div ref={ref} style={{ height: '100%' }} />
    </>
  );
}
