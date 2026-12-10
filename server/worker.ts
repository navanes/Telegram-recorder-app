import { ApiError, authenticate } from './auth';
import { authorizedChannel, channelReference, MAX_FILE_BYTES, safeFilename, validateMedia, validateCaption } from './delivery';
import { telegram } from './telegram';
import {countUsage,usageObject,type UsageBinding} from './usage';
export {UsageStats} from './usage';

interface Env {
  TELEGRAM_BOT_TOKEN?: string;
  STATS_ADMIN_USER_ID?:string;
  TELEGRAM_WEBHOOK_SECRET?:string;
  USAGE_TRACKING_ENABLED?:string;
  USAGE_STATS?:UsageBinding;
  ASSETS: { fetch(request: Request): Promise<Response> };
  SEND_LIMITER?: { limit(options: { key: string }): Promise<{success:boolean}> };
}
const json = (value: unknown, status=200) => new Response(JSON.stringify(value), {status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});

async function limitedBody(request: Request, maxBytes: number): Promise<ArrayBuffer> {
  const size = request.headers.get('Content-Length');
  if (size && Number(size) > maxBytes) throw new ApiError(413,'Upload too large. Direct bot uploads are limited to 20 MiB; use Download file instead.');
  if (!request.body) throw new ApiError(400,'Missing request body.');
  const reader = request.body.getReader();
  const chunks: Uint8Array[]=[];let total=0;
  try {
    while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;
      if(total>maxBytes){await reader.cancel();throw new ApiError(413,'Upload too large. Download and attach the recording manually.');}
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  return bytes.buffer;
}

function secureEqual(a:string,b:string){
  const left=new TextEncoder().encode(a),right=new TextEncoder().encode(b);let diff=left.length^right.length;
  for(let i=0;i<right.length;i++)diff|=(left[i]??0)^right[i];return diff===0;
}

export function createWorker(fetcher: typeof fetch = fetch) {
  return {
    async fetch(request: Request, env: Env): Promise<Response> {
      const url=new URL(request.url);
      if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
      try {
        if (!['/api/channel','/api/send','/api/usage/open','/api/usage/me','/api/usage/stats','/api/usage/setup-webhook','/api/telegram-webhook'].includes(url.pathname)) throw new ApiError(404,'API route not found.');
        if (request.method !== 'POST') throw new ApiError(405,'Use POST for this request.');
        if(url.pathname==='/api/telegram-webhook'){
          if(!env.TELEGRAM_WEBHOOK_SECRET||!secureEqual(request.headers.get('X-Telegram-Bot-Api-Secret-Token')??'',env.TELEGRAM_WEBHOOK_SECRET))throw new ApiError(403,'Invalid webhook signature.');
          if(env.USAGE_TRACKING_ENABLED!=='true'||!env.USAGE_STATS)return json({ok:true});
          const raw=await limitedBody(request,65536);let update:{message?:{date?:number;chat?:{type?:string};from?:{id?:number;is_bot?:boolean};text?:string}};
          try{update=JSON.parse(new TextDecoder().decode(raw));}catch{throw new ApiError(400,'Invalid webhook update.');}
          const message=update?.message;
          if(message?.chat?.type==='private'&&!message.from?.is_bot&&Number.isSafeInteger(message.from?.id)&&Number(message.from?.id)>0&&/^\/start(?:@TeleVoiceRecorderBot)?(?:\s|$)/i.test(message.text??'')){
            // Duplicate deliveries and repeated /start commands only set flags.
            // Never save messages, names, usernames, media IDs, or raw user IDs.
            await countUsage(env.USAGE_STATS,message.from!.id!,'bot');
          }
          return json({ok:true});
        }
        if (request.headers.get('Origin') !== url.origin) throw new ApiError(403,'Send from the recorder app on this site.');
        if (!env.TELEGRAM_BOT_TOKEN) throw new ApiError(503,'Bot delivery is not configured yet. The owner must add TELEGRAM_BOT_TOKEN as a Cloudflare runtime secret. Download and device sharing still work.');
        const user=await authenticate(request.headers.get('X-Telegram-Init-Data') ?? '',env.TELEGRAM_BOT_TOKEN);
        if(url.pathname==='/api/usage/me')return json({userId:user.id,isAdmin:env.STATS_ADMIN_USER_ID===String(user.id),adminConfigured:!!env.STATS_ADMIN_USER_ID});
        if(url.pathname==='/api/usage/open'){
          if(env.USAGE_TRACKING_ENABLED!=='true'||!env.USAGE_STATS)return json({counted:false});
          if(env.SEND_LIMITER&&!(await env.SEND_LIMITER.limit({key:`telegram-recorder:usage:${user.id}`})).success)throw new ApiError(429,'Usage event rate limited.');
          await countUsage(env.USAGE_STATS,user.id,'recorder');return json({counted:true});
        }
        if(url.pathname==='/api/usage/stats'||url.pathname==='/api/usage/setup-webhook'){
          if(!env.STATS_ADMIN_USER_ID)throw new ApiError(503,'Owner setup needed: use Show my Telegram ID and add that ID as the STATS_ADMIN_USER_ID runtime variable in Cloudflare.');
          if(env.STATS_ADMIN_USER_ID!==String(user.id))throw new ApiError(403,'Usage statistics are private to the configured owner.');
          if(!env.USAGE_STATS)throw new ApiError(503,'Usage storage is not configured.');
          if(url.pathname==='/api/usage/stats'){
            const response=await usageObject(env.USAGE_STATS).fetch(new Request('https://usage.internal/summary'));
            if(!response.ok)throw new ApiError(503,'Usage statistics are temporarily unavailable.');
            return json(await response.json());
          }
          if(env.USAGE_TRACKING_ENABLED!=='true')throw new ApiError(503,'Usage tracking is disabled. Enable USAGE_TRACKING_ENABLED first.');
          if(!env.TELEGRAM_WEBHOOK_SECRET||!/^[A-Za-z0-9_-]{32,256}$/.test(env.TELEGRAM_WEBHOOK_SECRET))throw new ApiError(503,'Add TELEGRAM_WEBHOOK_SECRET as a Cloudflare runtime Secret: 32–256 random letters, numbers, underscores or hyphens.');
          const target=`${url.origin}/api/telegram-webhook`;
          const existing=await telegram<{url:string}>(env.TELEGRAM_BOT_TOKEN,'getWebhookInfo',{},fetcher);
          if(existing.url&&existing.url!==target)throw new ApiError(409,'This bot already has a different webhook. It was left unchanged. Check the existing integration before replacing it.');
          await telegram(env.TELEGRAM_BOT_TOKEN,'setWebhook',{url:target,secret_token:env.TELEGRAM_WEBHOOK_SECRET,allowed_updates:['message']},fetcher);
          return json({configured:true,message:'Bot Start counting enabled for future updates. Existing pending updates may also arrive. No welcome messages are sent.'});
        }
        if(env.SEND_LIMITER && !(await env.SEND_LIMITER.limit({key:`telegram-recorder:${user.id}`})).success) throw new ApiError(429,'Too many requests. Wait a minute before trying again.');
        if(url.pathname==='/api/channel'){
          const raw=await limitedBody(request,2048);let data:{channel?:unknown};
          try {data=JSON.parse(new TextDecoder().decode(raw));}catch{throw new ApiError(400,'Invalid channel request.');}
          const channel=await authorizedChannel(env.TELEGRAM_BOT_TOKEN,channelReference(data?.channel),user.id,fetcher);
          return json({channel:{id:channel.id,title:channel.title ?? 'Telegram channel',username:channel.username}});
        }
        const contentType=request.headers.get('Content-Type') ?? '';
        if(!contentType.startsWith('multipart/form-data;'))throw new ApiError(415,'Upload a multipart recording.');
        const body=await limitedBody(request,MAX_FILE_BYTES+65536);
        let form:FormData;
        try {form=await new Response(body,{headers:{'Content-Type':contentType}}).formData();}catch{throw new ApiError(400,'Invalid recording upload.');}
        const file=form.get('file');
        if(!(file instanceof File))throw new ApiError(400,'Select a recording first.');
        validateMedia(file);
        const caption=validateCaption(form.get('caption'));
        const destination=form.get('destination');
        let chatId=user.id,destinationTitle='your private bot chat';
        if(destination==='channel'){
          const channel=await authorizedChannel(env.TELEGRAM_BOT_TOKEN,channelReference(form.get('channel')),user.id,fetcher);
          chatId=channel.id;destinationTitle=channel.title ?? 'your channel';
        }else if(destination!=='self')throw new ApiError(400,'Choose your bot chat or a verified channel.');
        // Always send as a document. No unverified voice/video-note claims, and no
        // accepting a client-provided recipient for private-chat delivery.
        const upload=new FormData();upload.set('chat_id',String(chatId));upload.set('document',file,safeFilename(file));
        if(caption)upload.set('caption',caption);
        const result=await telegram<{message_id:number;chat:{id:number}}>(env.TELEGRAM_BOT_TOKEN,'sendDocument',upload,fetcher);
        return json({sent:true,messageId:result.message_id,destinationTitle,format:'document'});
      }catch(e){
        if(e instanceof ApiError)return json({error:e.message},e.status);
        // Do not log media, launch data, tokens, URLs containing tokens, or raw errors.
        return json({error:'Delivery could not be completed. Your local recording is retained. Check the destination before retrying.'},500);
      }
    },
  };
}
export default createWorker();
