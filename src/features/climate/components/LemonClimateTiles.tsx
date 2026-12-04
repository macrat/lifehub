import ThermostatIcon from '@mui/icons-material/Thermostat';
import WaterDropOutlinedIcon from '@mui/icons-material/WaterDropOutlined';
import type { LemonClimate } from '../../../../shared/climate.ts';
import { StatusTile, StatusTileSkeleton, TileGrid } from '../../../lib/ui/StatusTile.tsx';

/** 値が無いとき（温湿度計を選んでいない・直近 24 時間に記録が無い） */
const UNKNOWN = '—';

type Props = { climate: LemonClimate | null };

/**
 * レモンの木のそばの温湿度計の、直近 24 時間の気温と湿度の最低〜最高（「12.1〜16.8℃」「34〜45%」）の 2 タイル（レモン画面）。
 * 乾燥と冷えのどちらが不調の元かを見るためのもので、今の値ではなく 1 日の上下を出す。今の値・補足・期間の名前は出さない
 * （値だけで読めるよう、どのタイルも 2 段にする）。
 * 推移の画面がまだ無いので、押せないタイルにする。
 */
export function LemonClimateTiles({ climate }: Props) {
  const range = climate?.range;
  return (
    <TileGrid columns={2}>
      <StatusTile
        icon={<ThermostatIcon />}
        label="気温"
        value={
          range
            ? `${range.minTemperature.toFixed(1)}〜${range.maxTemperature.toFixed(1)}℃`
            : UNKNOWN
        }
      />
      <StatusTile
        icon={<WaterDropOutlinedIcon />}
        label="湿度"
        value={range ? `${range.minHumidity}〜${range.maxHumidity}%` : UNKNOWN}
      />
    </TileGrid>
  );
}

/** 読み込み中の骨組み（2 タイル・2 段） */
export function LemonClimateTilesSkeleton() {
  return (
    <TileGrid columns={2}>
      <StatusTileSkeleton withSub={false} />
      <StatusTileSkeleton withSub={false} />
    </TileGrid>
  );
}
