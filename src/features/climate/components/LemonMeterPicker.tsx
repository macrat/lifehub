import FormControlLabel from '@mui/material/FormControlLabel';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import type { ClimateMeter } from '../../../../shared/climate.ts';

type Props = {
  meters: readonly ClimateMeter[];
  onSelect: (meter: ClimateMeter) => void;
};

/** レモンのタブに出す温湿度計を 1 台選ぶラジオボタンの一覧（名前は SwitchBot のアプリで付けた名前のまま） */
export function LemonMeterPicker({ meters, onSelect }: Props) {
  const selected = meters.find((meter) => meter.nearLemon);
  return (
    <RadioGroup
      aria-label="レモンのタブに表示するセンサー"
      value={selected?.deviceId ?? ''}
      onChange={(_, deviceId) => {
        const meter = meters.find((m) => m.deviceId === deviceId);
        if (meter) onSelect(meter);
      }}
      sx={{ px: 2, py: 1 }}
    >
      {meters.map((meter) => (
        <FormControlLabel
          key={meter.deviceId}
          value={meter.deviceId}
          control={<Radio />}
          label={meter.name}
        />
      ))}
    </RadioGroup>
  );
}
