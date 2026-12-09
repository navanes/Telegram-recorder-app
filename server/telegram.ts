import { ApiError } from './auth';

export async function telegram<T>(token: string, method: string, data: FormData | Record<string, unknown>, fetcher: typeof fetch = fetch): Promise<T> {
  let response: Response;
  try {
    response = await fetcher(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      ...(data instanceof FormData ? { body: data } : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
      signal: AbortSignal.timeout(90000),
    });
  } catch {
    // Fetch errors can include the request URL, which contains the bot token.
    throw new ApiError(502, 'Telegram connection interrupted. Check the destination chat before retrying; delivery may have completed. Your local recording is retained.');
  }
  let payload: { ok: boolean; result?: T; error_code?: number };
  try { payload = await response.json(); } catch { throw new ApiError(502, 'Telegram returned an unreadable response. Check the chat before retrying.'); }
  if (!response.ok || !payload.ok) {
    if (payload.error_code === 429) throw new ApiError(429, 'Telegram rate limit reached. Wait a minute before trying again.');
    if (payload.error_code === 403) throw new ApiError(403, 'Telegram refused delivery. Start or unblock the bot, or check its channel posting permissions.');
    throw new ApiError(502, 'Telegram could not complete this request. Check the bot and destination settings before retrying.');
  }
  return payload.result as T;
}
