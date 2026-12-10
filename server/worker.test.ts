import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createWorker } from './worker';
import { MAX_FILE_BYTES, canPost, validateMedia } from './delivery';

const token='123456:only-a-test-token';
const origin='https://recorder.example';
function initData(){
  const params=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:123})});
  const secret=createHmac('sha256','WebAppData').update(token).digest();
  const data=[...params.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${k}=${v}`).join('\n');
  params.set('hash',createHmac('sha256',secret).update(data).digest('hex'));return params.toString();
}
function request(path:string,body:FormData|Record<string,unknown>,signature=initData(),source=origin){
  return new Request(origin+path,{method:'POST',headers:{Origin:source,'X-Telegram-Init-Data':signature,...(body instanceof FormData?{}:{'Content-Type':'application/json'})},body:body instanceof FormData?body:JSON.stringify(body)});
}
const env={TELEGRAM_BOT_TOKEN:token,ASSETS:{fetch:async()=>new Response('static app')}};
function upload(destination='self',channel?:string){const form=new FormData();form.set('destination',destination);form.set('file',new File([new Uint8Array(44)],'user-file.wav',{type:'audio/wav'}));if(channel)form.set('channel',channel);return form;}
function mockTelegram(options:{userRole?:string;userPost?:boolean;botPost?:boolean;type?:string;error?:number}={}){
  const calls:{method:string;data:FormData|Record<string,unknown>}[]=[];
  const fetcher=(async(input:RequestInfo|URL,init?:RequestInit)=>{
    const method=String(input).split('/').at(-1)!;
    const data=init?.body instanceof FormData?init.body:JSON.parse(init!.body as string);
    calls.push({method,data});
    if(options.error)return Response.json({ok:false,error_code:options.error},{status:options.error});
    let result:unknown;
    if(method==='getMe')result={id:456};
    if(method==='getChat')result={id:-100123456,type:options.type??'channel',title:'Test channel',username:'testchannel'};
    if(method==='getChatMember')result=(data as {user_id:number}).user_id===123?{status:options.userRole??'administrator',can_post_messages:options.userPost??true}:{status:'administrator',can_post_messages:options.botPost??true};
    if(method==='sendDocument')result={message_id:789,chat:{id:123}};
    return Response.json({ok:true,result});
  }) as typeof fetch;
  return {fetcher,calls};
}
test('self upload uses signed user as recipient, ignoring a forged chat_id',async()=>{
  const mock=mockTelegram();const form=upload();form.set('chat_id','999');
  const result=await createWorker(mock.fetcher).fetch(request('/api/send',form),env);
  assert.equal(result.status,200);assert.equal(mock.calls.length,1);
  assert.equal(mock.calls[0].method,'sendDocument');assert.equal((mock.calls[0].data as FormData).get('chat_id'),'123');
});
test('channel publication checks both memberships and posts to canonical channel ID',async()=>{
  const mock=mockTelegram();const result=await createWorker(mock.fetcher).fetch(request('/api/send',upload('channel','@testchannel')),env);
  assert.equal(result.status,200);assert.equal(mock.calls.filter(c=>c.method==='getChatMember').length,2);
  const send=mock.calls.find(c=>c.method==='sendDocument')!;assert.equal((send.data as FormData).get('chat_id'),'-100123456');
});
test('ordinary members, non-posting admins, non-channels, and a bot without posting rights cannot publish',async()=>{
  for(const options of [{userRole:'member'},{userPost:false},{botPost:false},{type:'supergroup'}]){
    const mock=mockTelegram(options);const result=await createWorker(mock.fetcher).fetch(request('/api/send',upload('channel','@testchannel')),env);
    assert.ok([400,403].includes(result.status));assert.ok(!mock.calls.some(c=>c.method==='sendDocument'));
  }
});
test('invalid signatures and cross-origin requests never contact Telegram',async()=>{
  const mock=mockTelegram();const worker=createWorker(mock.fetcher);
  assert.equal((await worker.fetch(request('/api/send',upload(),'forged'),env)).status,401);
  assert.equal((await worker.fetch(request('/api/send',upload(),initData(),'https://evil.example'),env)).status,403);
  assert.equal(mock.calls.length,0);
});
test('missing secret and configured rate limit return clear failures without sending',async()=>{
  const mock=mockTelegram();const worker=createWorker(mock.fetcher);
  assert.equal((await worker.fetch(request('/api/send',upload()),{...env,TELEGRAM_BOT_TOKEN:undefined})).status,503);
  assert.equal((await worker.fetch(request('/api/send',upload()),{...env,SEND_LIMITER:{limit:async()=>({success:false})}})).status,429);
  assert.equal(mock.calls.length,0);
});
test('channel verification returns name and canonical ID without sending media',async()=>{
  const mock=mockTelegram();const response=await createWorker(mock.fetcher).fetch(request('/api/channel',{channel:'@testchannel'}),env);
  assert.equal(response.status,200);assert.deepEqual((await response.json()).channel,{id:-100123456,title:'Test channel',username:'testchannel'});
  assert.ok(!mock.calls.some(c=>c.method==='sendDocument'));
});
test('upstream token-bearing errors are redacted and delivery uncertainty is explained',async()=>{
  const worker=createWorker((async()=>{throw new Error(`secret URL https://api.telegram.org/bot${token}/sendDocument`);}) as typeof fetch);
  const response=await worker.fetch(request('/api/send',upload()),env);const body=await response.text();
  assert.equal(response.status,502);assert.ok(!body.includes(token));assert.match(body,/Check the destination chat before retrying/);
});
test('20 MiB limit, unsupported types, and empty files fail before sending',async()=>{
  assert.throws(()=>validateMedia(new File([],'empty.wav',{type:'audio/wav'})));
  assert.throws(()=>validateMedia(new File(['hi'],'wrong.html',{type:'text/html'})));
  assert.throws(()=>validateMedia(new File([new Uint8Array(MAX_FILE_BYTES+1)],'large.wav',{type:'audio/wav'})));
  assert.equal(canPost({status:'creator'}),true);assert.equal(canPost({status:'administrator',can_post_messages:false}),false);
});
test('static assets still load and unknown API paths do not fall back to HTML',async()=>{
  const worker=createWorker();assert.equal(await (await worker.fetch(new Request(origin),env)).text(),'static app');
  assert.equal((await worker.fetch(request('/api/missing',{}),env)).status,404);
});

test('user captions reach Telegram verbatim as plain text for self and channel delivery',async()=>{
  for(const destination of ['self','channel']){
    const mock=mockTelegram();const form=upload(destination,destination==='channel'?'@testchannel':undefined);form.set('caption','Interview\n<not HTML> & notes 🎙️');
    const response=await createWorker(mock.fetcher).fetch(request('/api/send',form),env);assert.equal(response.status,200);
    const send=mock.calls.find(c=>c.method==='sendDocument')!.data as FormData;
    assert.equal(send.get('caption'),'Interview\n<not HTML> & notes 🎙️');assert.equal(send.get('parse_mode'),null);
  }
});
test('oversized captions are rejected before contacting Telegram and blank captions are omitted',async()=>{
  const mock=mockTelegram();const form=upload();form.set('caption','a'.repeat(1025));
  assert.equal((await createWorker(mock.fetcher).fetch(request('/api/send',form),env)).status,400);assert.equal(mock.calls.length,0);
  const blank=upload();blank.set('caption','   ');assert.equal((await createWorker(mock.fetcher).fetch(request('/api/send',blank),env)).status,200);
  assert.equal((mock.calls[0].data as FormData).get('caption'),null);
});

function statsBinding(){
  const events:unknown[]=[];
  return {events,binding:{idFromName:()=>({}),get:()=>({fetch:async(request:Request)=>{
    if(new URL(request.url).pathname==='/event'){events.push(await request.json());return Response.json({counted:true});}
    return Response.json({recorderUsers:2,botStarters:3});
  }})}};
}
test('recorder openings count only the authenticated user and private stats reject other users',async()=>{
  const stats=statsBinding();const worker=createWorker();const configured={...env,USAGE_TRACKING_ENABLED:'true',USAGE_STATS:stats.binding,STATS_ADMIN_USER_ID:'999'};
  assert.equal((await worker.fetch(request('/api/usage/open',{userId:999}),configured)).status,200);
  assert.equal((stats.events[0] as {userId:number}).userId,123);
  assert.equal((await worker.fetch(request('/api/usage/stats',{}),configured)).status,403);
  assert.equal((await worker.fetch(request('/api/usage/stats',{}),{...configured,STATS_ADMIN_USER_ID:'123'})).status,200);
  assert.equal((await worker.fetch(request('/api/usage/open',{},'forged'),configured)).status,401);
});
test('webhook requires its secret and counts private Start commands only, without sending messages',async()=>{
  const stats=statsBinding(),mock=mockTelegram();const configured={...env,USAGE_TRACKING_ENABLED:'true',USAGE_STATS:stats.binding,TELEGRAM_WEBHOOK_SECRET:'test-webhook-secret-which-is-long-enough'};
  function webhook(update:unknown,secret=configured.TELEGRAM_WEBHOOK_SECRET){return new Request(origin+'/api/telegram-webhook',{method:'POST',headers:{'X-Telegram-Bot-Api-Secret-Token':secret},body:JSON.stringify(update)});}
  const worker=createWorker(mock.fetcher);
  assert.equal((await worker.fetch(webhook({message:{chat:{type:'private'},from:{id:456},text:'/start'}}),configured)).status,200);
  assert.equal(stats.events.length,1);assert.equal((stats.events[0] as {userId:number}).userId,456);
  await worker.fetch(webhook({message:{chat:{type:'private'},from:{id:789},text:'private caption text'}}),configured);
  await worker.fetch(webhook({message:{chat:{type:'channel'},from:{id:789},text:'/start'}}),configured);
  assert.equal(stats.events.length,1);assert.equal(mock.calls.length,0);
  assert.equal((await worker.fetch(webhook({},'wrong-secret'),configured)).status,403);
});
test('owner-only webhook setup never replaces a different existing webhook',async()=>{
  const stats=statsBinding();const methods:string[]=[];
  const fetcher=(async(input:RequestInfo|URL)=>{const method=String(input).split('/').at(-1)!;methods.push(method);return Response.json({ok:true,result:{url:'https://another.example/webhook'}});}) as typeof fetch;
  const configured={...env,USAGE_TRACKING_ENABLED:'true',USAGE_STATS:stats.binding,STATS_ADMIN_USER_ID:'123',TELEGRAM_WEBHOOK_SECRET:'test-webhook-secret-which-is-long-enough'};
  const response=await createWorker(fetcher).fetch(request('/api/usage/setup-webhook',{}),configured);
  assert.equal(response.status,409);assert.deepEqual(methods,['getWebhookInfo']);
  assert.equal((await createWorker(fetcher).fetch(request('/api/usage/setup-webhook',{}),{...configured,STATS_ADMIN_USER_ID:'999'})).status,403);
});

test('owner webhook setup registers only the expected URL and secret, preserving pending updates',async()=>{
  const stats=statsBinding();const calls:{method:string;data:Record<string,unknown>}[]=[];
  const fetcher=(async(input:RequestInfo|URL,init?:RequestInit)=>{const method=String(input).split('/').at(-1)!;calls.push({method,data:JSON.parse(init!.body as string)});return Response.json({ok:true,result:method==='getWebhookInfo'?{url:''}:true});}) as typeof fetch;
  const configured={...env,USAGE_TRACKING_ENABLED:'true',USAGE_STATS:stats.binding,STATS_ADMIN_USER_ID:'123',TELEGRAM_WEBHOOK_SECRET:'test-webhook-secret-which-is-long-enough'};
  const response=await createWorker(fetcher).fetch(request('/api/usage/setup-webhook',{}),configured);assert.equal(response.status,200);assert.deepEqual(calls.map(c=>c.method),['getWebhookInfo','setWebhook']);
  assert.equal(calls[1].data.url,origin+'/api/telegram-webhook');assert.equal(calls[1].data.secret_token,configured.TELEGRAM_WEBHOOK_SECRET);assert.deepEqual(calls[1].data.allowed_updates,['message']);assert.equal(calls[1].data.drop_pending_updates,undefined);
  assert.ok(!(await response.text()).includes(configured.TELEGRAM_WEBHOOK_SECRET));
});
test('turning usage tracking off stops recorder and bot-event writes',async()=>{
  const stats=statsBinding();const configured={...env,USAGE_TRACKING_ENABLED:'false',USAGE_STATS:stats.binding,TELEGRAM_WEBHOOK_SECRET:'test-webhook-secret-which-is-long-enough'};
  const worker=createWorker();const response=await worker.fetch(request('/api/usage/open',{}),configured);assert.equal((await response.json()).counted,false);
  await worker.fetch(new Request(origin+'/api/telegram-webhook',{method:'POST',headers:{'X-Telegram-Bot-Api-Secret-Token':configured.TELEGRAM_WEBHOOK_SECRET},body:JSON.stringify({message:{chat:{type:'private'},from:{id:456},text:'/start'}})}),configured);
  assert.equal(stats.events.length,0);
});
