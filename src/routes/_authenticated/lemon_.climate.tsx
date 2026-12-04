import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import type { ClimateMeter, ClimateReading } from '../../../shared/climate.ts';
import type { CareLog } from '../../../shared/lemon.ts';
import { ClimateChart } from '../../features/climate/components/ClimateChart.tsx';
import { MeterMenu } from '../../features/climate/components/MeterMenu.tsx';
import { NoMetersMessage } from '../../features/climate/components/NoMetersMessage.tsx';
import {
  climateMetersQueryOptions,
  climateReadingHistory,
} from '../../features/climate/queries.ts';
import { climateSearchSchema, meterToShow } from '../../features/climate/search.ts';
import { useClimateChart } from '../../features/climate/use-climate-chart.ts';
import { careLogHistory } from '../../features/lemon/queries.ts';
import { useScreenHistory, useScreenQueries } from '../../lib/screen-data.ts';
import { usePatchSearch } from '../../lib/search.ts';
import { FILL_HEIGHT, FILL_MARGIN_BOTTOM } from '../../lib/ui/layout.ts';
import { EmptyMessage } from '../../lib/ui/QueryView.tsx';
import { SubPageBar } from '../../lib/ui/SubPageBar.tsx';

export const Route = createFileRoute('/_authenticated/lemon_/climate')({
  validateSearch: climateSearchSchema,
  // グラフを指で動かす画面なので、引っ張って更新はしない
  staticData: { noPullToRefresh: true },
  component: ClimatePage,
});

/** 読み込む前の記録（描くたびに別の空の配列を作ると、グラフが毎回描き直される） */
const NO_READINGS: ClimateReading[] = [];
const NO_CARE_LOGS: CareLog[] = [];

/**
 * 温湿度の推移（レモンの画面の気温・湿度のタイルから開く）。上が気温、下が湿度のグラフに、世話の記録の縦線を通す。
 * AppBar は戻るボタン・出している温湿度計の名前と ▼（ほかの温湿度計に切り替えるメニュー。URL の meter）・右端の設定
 * （レモンのタブに出す温湿度計を選ぶ画面）。期間は出さず、開いたときは今までの 1 週間で、左へ動かすと過去を読み足す。
 * 下部ナビには置かないので、レモンのタブの中の画面として扱う（パスが /lemon で始まる）。
 */
function ClimatePage() {
  const { meter: deviceId } = Route.useSearch();
  const navigate = useNavigate();
  const patchSearch = usePatchSearch();
  // この画面が読むもの: 温湿度計の一覧（出す 1 台を決める）。推移と世話の記録は 1 台が決まってから読む（`MeterClimate`）
  const [metersQuery] = useScreenQueries([climateMetersQueryOptions]);
  const meters = metersQuery.data;
  const meter = meters && meterToShow(meters, deviceId);

  return (
    <>
      <SubPageBar
        title={
          meters &&
          meter && (
            <MeterMenu
              meters={meters}
              selected={meter}
              // 切り替えは履歴に積まない（戻るでレモンの画面へ戻れるように）
              onSelect={(meter) => patchSearch({ meter }, { replace: true })}
            />
          )
        }
        fallback="/lemon"
      >
        <IconButton
          aria-label="レモンのタブに表示するセンサー"
          onClick={() => navigate({ to: '/lemon/climate/sensor' })}
        >
          <SettingsOutlinedIcon />
        </IconButton>
      </SubPageBar>
      <Box sx={{ height: FILL_HEIGHT, mb: FILL_MARGIN_BOTTOM, position: 'relative' }}>
        {meters && !meter ? (
          <NoMetersMessage />
        ) : (
          meter && <MeterClimate key={meter.deviceId} meter={meter} />
        )}
      </Box>
    </>
  );
}

/**
 * 1 台の温湿度計の推移のグラフ。推移と世話の記録を読み、グラフを左へ動かすと出している期間の手前まで読み足す
 * （`useClimateChart`）。温湿度計を切り替えたら作り直す（key）ので、期間も開いたときの 1 週間に戻る。
 */
function MeterClimate({ meter }: { meter: ClimateMeter }) {
  const readings = useScreenHistory(climateReadingHistory, { deviceId: meter.deviceId });
  const careLogs = useScreenHistory(careLogHistory, {});
  const readingItems = readings.query.data ?? NO_READINGS;
  const careLogItems = careLogs.query.data ?? NO_CARE_LOGS;
  const chart = useClimateChart(
    readingItems,
    readings.loadEarlier,
    careLogItems,
    careLogs.loadEarlier,
  );
  if (readings.ready && readingItems.length === 0 && !readings.loadEarlier) {
    return (
      <EmptyMessage>まだ記録がありません（毎時の取り込みで 1 回分ずつ記録します）</EmptyMessage>
    );
  }
  return (
    <ClimateChart
      readings={readingItems}
      careLogs={careLogItems}
      axis={chart.axis}
      window={chart.window}
      onWindowChange={chart.onWindowChange}
    />
  );
}
