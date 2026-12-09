export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export interface TelegramUser { id: number; first_name?: string }

// Verify Telegram's signed launch data. Never use initDataUnsafe as authentication.
export async function authenticate(initData: string, token: string, now = Date.now() / 1000): Promise<TelegramUser> {
  if (!initData || initData.length > 16384) throw new ApiError(401, 'Open the recorder from the bot menu in Telegram.');
  const params = new URLSearchParams(initData);
  const keys = [...params.keys()];
  if (new Set(keys).size !== keys.length) throw new ApiError(401, 'Invalid Telegram launch data. Reopen the app.');
  const hash = params.get('hash') ?? '';
  if (!/^[a-f0-9]{64}$/i.test(hash)) throw new ApiError(401, 'Invalid Telegram signature. Reopen the app.');
  params.delete('hash');
  const data = [...params.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k,v]) => `${k}=${v}`).join('\n');
  const encoder = new TextEncoder();
  async function hmac(key: Uint8Array, text: string) {
    const cryptoKey = await crypto.subtle.importKey('raw', key as Uint8Array<ArrayBuffer>, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(text)));
  }
  const secret = await hmac(encoder.encode('WebAppData'), token);
  const actual = await hmac(secret, data);
  const expected = Uint8Array.from(hash.match(/../g)!, s => parseInt(s,16));
  let difference = 0;
  for (let i=0; i<actual.length; i++) difference |= actual[i] ^ expected[i];
  if (difference) throw new ApiError(401, 'Invalid Telegram signature. Reopen the app.');
  const timestamp = Number(params.get('auth_date'));
  if (!Number.isFinite(timestamp) || timestamp <= 0 || now-timestamp > 3600 || timestamp-now > 30) {
    throw new ApiError(401, 'Telegram session expired. Export your recording before closing, then reopen from the bot menu.');
  }
  let user: TelegramUser;
  try { user = JSON.parse(params.get('user') ?? 'null'); } catch { throw new ApiError(401, 'Invalid Telegram user.'); }
  if (!user || !Number.isSafeInteger(user.id) || user.id <= 0) throw new ApiError(401, 'Telegram user identity is missing.');
  return user;
}
