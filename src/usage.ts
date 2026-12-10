interface Summary {since:string;timezone:string;totalPeople:number;recorderUsers:number;botStarters:number;botOnly:number;today:number;last7Days:number;last30Days:number}
export function setupUsage(root:HTMLElement,canManage:()=>boolean=()=>true){
  root.innerHTML=`<details><summary>Usage statistics · owner only</summary><p class="subtle">Counts begin when tracking is enabled. Statistics are private; only your own Telegram ID is shown before owner access is configured.</p><button id="usageIdentity">Show my Telegram ID</button><p id="usageIdentityText" class="subtle" role="status"></p><div id="usageOwner" hidden><button id="usageRefresh">Refresh statistics</button><button id="usageWebhook">Enable bot Start counting…</button><div id="usageNumbers"></div></div><p id="usageStatus" class="subtle" role="status"></p></details>`;
  const get=<T extends HTMLElement>(id:string)=>root.querySelector<T>('#'+id)!;
  const app=window.Telegram?.WebApp;
  let reportedDay='';let reporting=false,working=false;
  const note=(text:string)=>{get('usageStatus').textContent=text;};
  async function api<T>(path:string):Promise<T>{
    if(!app?.initData)throw new Error('Open the recorder from @TeleVoiceRecorderBot to verify your identity.');
    const response=await fetch('/api/usage/'+path,{method:'POST',headers:{'X-Telegram-Init-Data':app.initData,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(30000)});
    const result=await response.json();if(!response.ok)throw new Error(result.error??'Statistics unavailable.');return result as T;
  }
  async function trackOpen(){
    const day=new Date().toISOString().slice(0,10);if(!app?.initData||reporting||reportedDay===day)return;
    reporting=true;
    try{const result=await api<{counted:boolean}>('open');if(result.counted)reportedDay=day;}catch{/* Usage must never prevent recording. */}finally{reporting=false;}
  }
  async function run(work:()=>Promise<void>){
    if(working)return;if(!canManage()){note('Finish recording or wait for the current edit to complete before opening owner controls.');return;}working=true;
    for(const id of ['usageIdentity','usageRefresh','usageWebhook'])get<HTMLButtonElement>(id).disabled=true;
    try{await work();}catch(e){note(e instanceof Error?e.message:'Statistics unavailable.');}
    finally{working=false;for(const id of ['usageIdentity','usageRefresh','usageWebhook'])get<HTMLButtonElement>(id).disabled=false;}
  }
  async function identity(){
    const result=await api<{userId:number;isAdmin:boolean;adminConfigured:boolean}>('me');
    get('usageIdentityText').textContent=`Your verified Telegram ID: ${result.userId}`;
    get('usageOwner').hidden=!result.isAdmin;
    if(!result.adminConfigured)note('Add your ID as the STATS_ADMIN_USER_ID runtime variable in this app’s Cloudflare settings, then reopen the app and check your ID again.');
    else if(!result.isAdmin)note('Usage statistics are available only to the configured owner.');
    else note('Owner verified. You can view statistics and enable bot Start counting.');
    return result.isAdmin;
  }
  async function refresh(){
    const stats=await api<Summary>('stats');const container=get('usageNumbers');container.replaceChildren();
    const table=document.createElement('table');const caption=document.createElement('caption');caption.textContent=`Tracked since ${new Date(stats.since).toLocaleString()} · daily windows use UTC`;table.append(caption);
    const rows:[string,number][]=[['Total unique people (either entry)',stats.totalPeople],['Opened the recorder · all time',stats.recorderUsers],['Pressed Start in the bot · all time',stats.botStarters],['Started bot, no tracked recorder open',stats.botOnly],['Opened recorder today',stats.today],['Unique recorder users · last 7 days',stats.last7Days],['Unique recorder users · last 30 days',stats.last30Days]];
    for(const [label,count] of rows){const row=document.createElement('tr'),name=document.createElement('th'),value=document.createElement('td');name.scope='row';name.textContent=label;value.textContent=String(count);row.append(name,value);table.append(row);}container.append(table);note('Statistics refreshed. These are observed unique users since tracking began, not historical totals for the bot.');
  }
  get('usageIdentity').onclick=()=>void run(async()=>{if(await identity())await refresh();});
  get('usageRefresh').onclick=()=>void run(refresh);
  get('usageWebhook').onclick=()=>void run(async()=>{
    if(!confirm('Enable receipt of Telegram bot updates to count private /start commands? Other message content will be ignored and not stored. An existing different webhook will be left unchanged.'))return;
    const result=await api<{message:string}>('setup-webhook');note(result.message);
  });
  void trackOpen();document.addEventListener('visibilitychange',()=>{if(!document.hidden)void trackOpen();});
}
