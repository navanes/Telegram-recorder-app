interface TelegramWebApp {
  initData: string;
  ready(): void;
  requestWriteAccess?: (callback: (granted: boolean) => void) => void;
  isVersionAtLeast?: (version: string) => boolean;
}
declare global { interface Window { Telegram?: { WebApp?: TelegramWebApp } } }

interface Options {
  getFile(): File;
  hasRecording(): boolean;
  isBusy(): boolean;
  setBusy(value: boolean): void;
  notice(message: string): void;
  captionChanged?(): void;
}
interface Channel { id: number; title: string; username?: string }
const MAX_FILE_BYTES=20*1024*1024;
class DeliveryError extends Error {
  constructor(message:string,public uncertain:boolean){super(message);}
}

export function setupTelegramDelivery(options: Options) {
  const root=document.getElementById('botDelivery')!;
  root.innerHTML=`<h3>Send through Telegram</h3>
    <p class="subtle">Only when you tap Send or Publish, the current edited file is uploaded through our Cloudflare server to Telegram. It is sent as a regular file, not a native voice/video-note bubble. Maximum 20 MiB; larger recordings can still be downloaded.</p>
    <label for="sendCaption">Caption (optional)</label><textarea id="sendCaption" rows="3" maxlength="1024" placeholder="Add a caption to your recording…"></textarea><p class="subtle">Up to 1,024 characters. Included in bot-chat and channel posts.</p><button id="sendToBot" class="primary">Send to my bot chat</button>
    <button id="allowBotMessages">Allow bot messages</button>
    <p id="telegramContext" class="subtle"></p>
    <details><summary>Publish to a channel · admins only</summary>
      <p class="subtle">Add @TeleVoiceRecorderBot to your channel as an administrator with Post Messages permission. You must also be its owner or an admin with posting rights. For private channels, enter the numeric -100… channel ID.</p>
      <label for="channelTarget">Channel @username or ID</label>
      <input id="channelTarget" type="text" placeholder="@yourchannel" autocomplete="off" spellcheck="false" maxlength="64">
      <button id="checkChannel">Verify channel</button>
      <p id="channelStatus" role="status" class="subtle">Verify a destination before publishing.</p>
      <button id="publishChannel" disabled>Publish to channel…</button>
    </details>
    <p id="deliveryStatus" role="status" aria-live="polite" class="subtle"></p>`;
  const element=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
  const app=window.Telegram?.WebApp;
  const inside=!!app?.initData;
  app?.ready();
  let verified:Channel|undefined;
  let uncertain=false;
  const status=(text:string)=>{element('deliveryStatus').textContent=text;options.notice(text);};
  function update(){
    const blocked=options.isBusy()||!inside;
    element<HTMLTextAreaElement>('sendCaption').disabled=options.isBusy();
    element<HTMLButtonElement>('sendToBot').disabled=blocked||!options.hasRecording();
    element<HTMLButtonElement>('allowBotMessages').disabled=blocked||!app?.requestWriteAccess||app?.isVersionAtLeast?.('6.9')===false;
    element<HTMLButtonElement>('checkChannel').disabled=blocked;
    element<HTMLInputElement>('channelTarget').disabled=blocked;
    element<HTMLButtonElement>('publishChannel').disabled=blocked||!options.hasRecording()||!verified;
    element('telegramContext').textContent=inside?'Destination: your private conversation with @TeleVoiceRecorderBot. Start the bot or allow messages before sending.':'Open this app using Open Recorder in @TeleVoiceRecorderBot to send or publish. Download and device sharing work outside Telegram.';
  }
  async function api<T>(path:string,body:FormData|Record<string,unknown>):Promise<T>{
    if(!app?.initData)throw new Error('Open the recorder from your Telegram bot menu first.');
    let response:Response;
    try{response=await fetch(path,{
      method:'POST',headers:{'X-Telegram-Init-Data':app.initData,...(body instanceof FormData?{}:{'Content-Type':'application/json'})},
      body:body instanceof FormData?body:JSON.stringify(body),
      signal:AbortSignal.timeout(110000),
    });}catch{throw new DeliveryError('Connection interrupted. Check the destination chat before retrying; delivery may have completed. Your local recording is retained.',true);}
    const contentType=response.headers.get('Content-Type') ?? '';
    if(!contentType.includes('application/json'))throw new Error('Bot delivery is not available on this deployment. Download still works.');
    const result=await response.json();
    if(!response.ok)throw new DeliveryError(result.error ?? 'Delivery failed. Your recording is retained.',response.status===502||response.status===500);
    return result as T;
  }
  async function run(work:()=>Promise<void>){
    if(options.isBusy())return;
    options.setBusy(true);update();
    try{await work();}catch(e){status(e instanceof Error?e.message:'Delivery failed. Your recording is retained.');}
    finally{options.setBusy(false);update();}
  }
  async function verify(){
    verified=undefined;update();
    const target=element<HTMLInputElement>('channelTarget').value.trim();
    const result=await api<{channel:Channel}>('/api/channel',{channel:target});
    verified=result.channel;
    element('channelStatus').textContent=`Verified: ${verified.title}${verified.username?` (@${verified.username})`:''}. Posting permissions will be checked again when you publish.`;
    update();return verified;
  }
  async function send(destination:'self'|'channel'){
    const file=options.getFile();
    const caption=element<HTMLTextAreaElement>('sendCaption').value.trim();
    if(file.size>MAX_FILE_BYTES)throw new Error('This file is larger than 20 MiB. Download it and attach it manually in Telegram.');
    if(uncertain&&!confirm('Check your destination chat first. A previous attempt may already have delivered this recording. Send another copy?'))return;
    let channel:Channel|undefined;
    if(destination==='channel'){
      channel=await verify();
      if(!confirm(`Publish “${file.name}” as a file to “${channel.title}”${channel.username?` (@${channel.username})`:''}? Channel subscribers will be able to access it.`))return;
    }
    const form=new FormData();form.set('destination',destination);form.set('file',file);form.set('caption',caption);
    if(channel)form.set('channel',String(channel.id));
    status(destination==='self'?'Uploading the edited file to your private bot chat…':`Publishing to ${channel!.title}…`);
    uncertain=true;
    try{
      const result=await api<{sent:boolean;destinationTitle:string}>('/api/send',form);
      uncertain=false;
      status(`Sent as a regular file to ${result.destinationTitle}. Your local recording is still available.`);
    }catch(e){
      if(e instanceof DeliveryError&&!e.uncertain)uncertain=false;
      throw e;
    }
  }
  element('sendToBot').onclick=()=>void run(()=>send('self'));
  element('publishChannel').onclick=()=>void run(()=>send('channel'));
  element('checkChannel').onclick=()=>void run(async()=>{await verify();status('Channel verified. Select Publish to channel to review and confirm the destination.');});
  element<HTMLInputElement>('channelTarget').oninput=()=>{verified=undefined;element('channelStatus').textContent='Destination changed. Verify this channel before publishing.';update();};
  element('allowBotMessages').onclick=()=>{
    if(options.isBusy()||!app?.requestWriteAccess)return;
    app.requestWriteAccess(granted=>status(granted?'Bot message permission granted. You can now send your recording.':'Bot messages were not enabled. Start or unblock @TeleVoiceRecorderBot before sending.'));
  };
  element<HTMLTextAreaElement>('sendCaption').oninput=()=>options.captionChanged?.();
  update();return {update,getCaption:()=>element<HTMLTextAreaElement>('sendCaption').value,setCaption:(value:string)=>{element<HTMLTextAreaElement>('sendCaption').value=value;}};
}
