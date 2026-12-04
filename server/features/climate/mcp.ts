import { z } from 'zod';
import { diffDays, today } from '../../../shared/date.ts';
import { ValidationError } from '../../lib/errors.ts';
import { dateRangeInput, jstDateTime } from '../../lib/mcp/time.ts';
import { compact, jsonResult, type McpRegistrar, READ_ONLY } from '../../lib/mcp/types.ts';
import * as service from './service.ts';

/** 期間: 既定は今日までの 7 日、最大 31 日。1 回ごとの値（readings）は 7 日まで（1 台で 1 日 24 件あり、文脈に収めるため） */
const range = dateRangeInput(7, 31);
const READINGS_MAX_DAYS = 7;

/** 温度は 0.1℃ まで（浮動小数の端数を出さない） */
const celsius = (value: number) => Math.round(value * 10) / 10;

export const registerClimateTools: McpRegistrar = (server) => {
  server.registerTool(
    'get_temperature_humidity',
    {
      title: '家の温湿度',
      description:
        '家にある温湿度計（名前は温湿度計に付けた名前）が 1 時間ごとに記録した温度（℃）と湿度（%）を、温湿度計ごと・日ごとの最低と最高で返す。nearLemonTree はレモンの木のそばの温湿度計。readings を true にすると 1 回ごとの値も返す。レモンの世話（水やりなど）の記録は read_timeline、東京の天気予報は get_weather。',
      inputSchema: z.object({
        from: range.shape.from.describe('最初の日（JST の YYYY-MM-DD）。省くと to の 6 日前'),
        to: range.shape.to.describe(
          '最後の日（その日を含む）。from も to も省くと今日まで 7 日間。期間は 31 日まで',
        ),
        readings: z
          .boolean()
          .optional()
          .describe(
            `1 回ごと（1 時間ごと）の値も返すか。期間が ${READINGS_MAX_DAYS} 日までのときだけ`,
          ),
      }),
      annotations: READ_ONLY,
    },
    async (input) => {
      // 記録は過去にしか無いので、期間を省けば今日で終わる 7 日にする（dateRangeInput の既定は今日から先）
      const period = range.resolve({
        from: input.from,
        to: input.to ?? (input.from ? undefined : today()),
      });
      const withReadings = input.readings ?? false;
      if (withReadings && diffDays(period.from, period.to) >= READINGS_MAX_DAYS) {
        throw new ValidationError(
          `readings は期間が ${READINGS_MAX_DAYS} 日までのときだけ返せます。期間を分けるか、readings を外してください`,
        );
      }
      const meters = await service.listClimate(period, { withReadings });
      return jsonResult({
        ...period,
        meters: meters.map((meter) =>
          compact({
            name: meter.name,
            nearLemonTree: meter.nearLemon || undefined,
            daily: meter.daily.map((day) => ({
              date: day.date,
              tempMin: celsius(day.minTemperature),
              tempMax: celsius(day.maxTemperature),
              humidityMin: day.minHumidity,
              humidityMax: day.maxHumidity,
            })),
            readings: meter.readings?.map((r) => ({
              at: jstDateTime(r.readAt),
              temp: celsius(r.temperature),
              humidity: r.humidity,
            })),
          }),
        ),
      });
    },
  );
};
