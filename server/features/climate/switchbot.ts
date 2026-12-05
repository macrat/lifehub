import { z } from 'zod';
import { fetchOk } from '../../lib/fetch.ts';

/**
 * SwitchBot のクラウド API（v1.1。https://github.com/OpenWonderLabs/SwitchBotAPI ）の呼び出し。
 * 署名・応答の検証・温湿度計の見分け方だけを持ち、保存も取り直しの順番も知らない（`service.ts` が持つ）。
 * 呼べるのはアカウントごとに 1 日 10,000 回まで。毎時、一覧 1 回と温湿度計の台数分の状態を読む。
 */

const BASE_URL = 'https://api.switch-bot.com/v1.1';

/** SwitchBot のアプリの開発者オプションで発行するトークンとシークレット（置き場所は `credentials.ts`） */
export type SwitchBotCredentials = { token: string; secret: string };

/**
 * 温湿度計の `deviceType`（Meter・Meter Plus・屋外用・Meter Pro・Meter Pro CO2）。家にある温湿度計を一覧から見つけるのに使う。
 * WHY NOT 温度を返すデバイスをすべて: Hub 2・Hub 3 も温湿度を返すが、温湿度計とは別のものとして買う物なので含めない。
 * 増やすときはここに足す。
 */
const METER_TYPES = new Set(['Meter', 'MeterPlus', 'WoIOSensor', 'MeterPro', 'MeterPro(CO2)']);

/** 応答の外側。HTTP が 200 でも、`statusCode` が 100 でなければ失敗（190 = デバイスとサーバーが同期していない など） */
const envelopeSchema = z.object({
  statusCode: z.number(),
  message: z.string().optional(),
  body: z.unknown(),
});

const devicesSchema = z.object({
  deviceList: z.array(
    z.object({ deviceId: z.string(), deviceName: z.string(), deviceType: z.string() }),
  ),
});

const statusSchema = z.object({ temperature: z.number(), humidity: z.number() });

/** 一覧で見つけた温湿度計 1 台 */
type Meter = { deviceId: string; name: string };

/** 温湿度計 1 台の今の値 */
type MeterStatus = { temperature: number; humidity: number };

/**
 * 要求の見出し。署名は `token + t + nonce` をシークレットで HMAC-SHA256 にかけた base64 を大文字にしたもの
 * （SwitchBot API の公式 README の手順どおり）。
 */
async function headers({ token, secret }: SwitchBotCredentials): Promise<Record<string, string>> {
  const t = String(Date.now());
  const nonce = crypto.randomUUID();
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(token + t + nonce));
  return {
    Authorization: token,
    sign: Buffer.from(signature).toString('base64').toUpperCase(),
    t,
    nonce,
  };
}

/** GET して応答の `body` を返す。HTTP の失敗も SwitchBot の失敗（`statusCode` が 100 以外）も投げる */
async function get(path: string, credentials: SwitchBotCredentials): Promise<unknown> {
  const res = await fetchOk(`${BASE_URL}${path}`, { headers: await headers(credentials) });
  const envelope = envelopeSchema.parse(await res.json());
  if (envelope.statusCode !== 100) {
    throw new Error(`SwitchBot ${path} failed: ${envelope.statusCode} ${envelope.message ?? ''}`);
  }
  return envelope.body;
}

/** アカウントのデバイスのうち温湿度計（`METER_TYPES`） */
export async function fetchMeters(credentials: SwitchBotCredentials): Promise<Meter[]> {
  const { deviceList } = devicesSchema.parse(await get('/devices', credentials));
  return deviceList
    .filter((device) => METER_TYPES.has(device.deviceType))
    .map((device) => ({ deviceId: device.deviceId, name: device.deviceName }));
}

/**
 * 温湿度計の今の値。SwitchBot のクラウドにある値で、ハブが温湿度計から集めて上げたもの。
 * いつ測った値かは応答に無い。
 * 温度も湿度もちょうど 0 なら、測った値ではないとして投げる。
 * WHY: SwitchBot は `statusCode` 100 の成功の応答のまま、測った値の代わりに温度 0・湿度 0 を返すことがある。
 * 0℃ と 0% が同時に出る空気は家の中にも外にも無いので、測った値として残すと最低気温・最低湿度を偽る。
 * WHY NOT 片方だけ 0 も弾く: 冬の外の 0℃ は本当の値でありうるので、両方そろったときだけにする。
 */
export async function fetchMeterStatus(
  credentials: SwitchBotCredentials,
  deviceId: string,
): Promise<MeterStatus> {
  const path = `/devices/${encodeURIComponent(deviceId)}/status`;
  const status = statusSchema.parse(await get(path, credentials));
  if (status.temperature === 0 && status.humidity === 0) {
    throw new Error(`SwitchBot ${path} returned 0°C and 0% as the status, not a measurement`);
  }
  return { temperature: status.temperature, humidity: Math.round(status.humidity) };
}
