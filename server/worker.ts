import { ApiError, authenticate } from './auth';
import { authorizedChannel, channelReference, MAX_FILE_BYTES, safeFilename, validateMedia, validateCaption } from './delivery';
import { telegram } from './telegram';

interface Env {
  TELEGRAM_BOT_TOKEN?: string;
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

export function createWorker(fetcher: typeof fetch = fetch) {
  return {
    async fetch(request: Request, env: Env): Promise<Response> {
      const url=new URL(request.url);
      if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
      try {
        if (!['/api/channel','/api/send'].includes(url.pathname)) throw new ApiError(404,'API route not found.');
        if (request.method !== 'POST') throw new ApiError(405,'Use POST for this request.');
        if (request.headers.get('Origin') !== url.origin) throw new ApiError(403,'Send from the recorder app on this site.');
        if (!env.TELEGRAM_BOT_TOKEN) throw new ApiError(503,'Bot delivery is not configured yet. The owner must add TELEGRAM_BOT_TOKEN as a Cloudflare runtime secret. Download and device sharing still work.');
        const user=await authenticate(request.headers.get('X-Telegram-Init-Data') ?? '',env.TELEGRAM_BOT_TOKEN);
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
