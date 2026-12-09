import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { authenticate } from './auth';

const token = '123456:test-only-not-a-real-token';
const now = 1800000000;
function signed(extra: Record<string,string> = {}) {
  const params = new URLSearchParams({ auth_date:String(now), user:JSON.stringify({id:123,first_name:'Test'}), ...extra });
  const secret = createHmac('sha256','WebAppData').update(token).digest();
  const data = [...params.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([k,v]) => `${k}=${v}`).join('\n');
  params.set('hash',createHmac('sha256',secret).update(data).digest('hex'));
  return params.toString();
}
test('valid Telegram HMAC identifies the actual signed user', async () => {
  assert.equal((await authenticate(signed(),token,now)).id,123);
});
test('forged identity and wrong bot token fail authentication', async () => {
  const params=new URLSearchParams(signed());params.set('user',JSON.stringify({id:999}));
  await assert.rejects(authenticate(params.toString(),token,now));
  await assert.rejects(authenticate(signed(),'wrong-token',now));
});
test('expired, future and duplicate launch fields are rejected', async () => {
  await assert.rejects(authenticate(signed({auth_date:String(now-3601)}),token,now));
  await assert.rejects(authenticate(signed({auth_date:String(now+31)}),token,now));
  await assert.rejects(authenticate(signed()+'&user=%7B%22id%22%3A999%7D',token,now));
});
test('unsigned, absent, and malformed user data are rejected', async () => {
  await assert.rejects(authenticate('',token,now));
  await assert.rejects(authenticate('user=123&hash=00',token,now));
  await assert.rejects(authenticate(signed({user:'null'}),token,now));
  await assert.rejects(authenticate(signed({user:'not-json'}),token,now));
});
