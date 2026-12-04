import { z } from 'zod';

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
export type Meter = { deviceId: string; name: string };

/** 温湿度計 1 台の今の値 */
export type MeterStatus = { temperature: number; humidity: number };

/**
 * 要求の見出し。署名は `token + t + nonce` をシークレットで HMAC-SHA256 にかけた base64。
 * WHY 大文字にしない: 公式の説明の文は「大文字にする」と書くが、同じ文書の JavaScript・Python のサンプルは
 * 大文字にしない。実際に呼んで確かめられているのは文よりコードのほうだと考え、サンプルに合わせる。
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
  return { Authorization: token, sign: Buffer.from(signature).toString('base64'), t, nonce };
}

/** GET して応答の `body` を返す。HTTP の失敗も SwitchBot の失敗（`statusCode` が 100 以外）も投げる */
async function get(path: string, credentials: SwitchBotCredentials): Promise<unknown> {
  const res = await fetch(`${BASE_URL}${path}`, { headers: await headers(credentials) });
  if (!res.ok) throw new Error(`SwitchBot ${path} returned ${res.status}`);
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
 */
export async function fetchMeterStatus(
  credentials: SwitchBotCredentials,
  deviceId: string,
): Promise<MeterStatus> {
  const status = statusSchema.parse(
    await get(`/devices/${encodeURIComponent(deviceId)}/status`, credentials),
  );
  return { temperature: status.temperature, humidity: Math.round(status.humidity) };
}
