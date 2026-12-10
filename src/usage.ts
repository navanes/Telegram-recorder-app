interface Summary {since:string;timezone:string;totalPeople:number;recorderUsers:number;botStarters:number;botOnly:number;today:number;last7Days:number;last30Days:number}
export function setupUsage(root:HTMLElement,canManage:()=>boolean=()=>true){
  root.hidden=true;root.replaceChildren();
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
    for(const id of ['usageRefresh','usageWebhook'])get<HTMLButtonElement>(id).disabled=true;
    try{await work();}catch(e){note(e instanceof Error?e.message:'Statistics unavailable.');}
    finally{working=false;for(const id of ['usageRefresh','usageWebhook'])get<HTMLButtonElement>(id).disabled=false;}
  }
  async function refresh(){
    const stats=await api<Summary>('stats');const container=get('usageNumbers');container.replaceChildren();
    const table=document.createElement('table');const caption=document.createElement('caption');caption.textContent=`Tracked since ${new Date(stats.since).toLocaleString()} · daily windows use UTC`;table.append(caption);
    const rows:[string,number][]=[['Total unique people (either entry)',stats.totalPeople],['Opened the recorder · all time',stats.recorderUsers],['Pressed Start in the bot · all time',stats.botStarters],['Started bot, no tracked recorder open',stats.botOnly],['Opened recorder today',stats.today],['Unique recorder users · last 7 days',stats.last7Days],['Unique recorder users · last 30 days',stats.last30Days]];
    for(const [label,count] of rows){const row=document.createElement('tr'),name=document.createElement('th'),value=document.createElement('td');name.scope='row';name.textContent=label;value.textContent=String(count);row.append(name,value);table.append(row);}container.append(table);note('Statistics refreshed. These are observed unique users since tracking began, not historical totals for the bot.');
  }
  async function showOwnerPanel(){
    try{
      const identity=await api<{isAdmin:boolean}>('me');
      if(!identity.isAdmin)return;
      root.innerHTML=`<details><summary>Usage statistics · owner only</summary><p class="subtle">Private usage counts. Only your verified owner account can view this panel.</p><button id="usageRefresh">Refresh statistics</button><button id="usageWebhook">Enable bot Start counting…</button><div id="usageNumbers"></div><p id="usageStatus" class="subtle" role="status"></p></details>`;
      root.hidden=false;
  get('usageRefresh').onclick=()=>void run(refresh);
  get('usageWebhook').onclick=()=>void run(async()=>{
    if(!confirm('Enable receipt of Telegram bot updates to count private /start commands? Other message content will be ignored and not stored. An existing different webhook will be left unchanged.'))return;
    const result=await api<{message:string}>('setup-webhook');note(result.message);
  });
      await run(refresh);
    }catch{/* Leave owner controls absent when identity cannot be verified. */}
  }
  void showOwnerPanel();
  void trackOpen();document.addEventListener('visibilitychange',()=>{if(!document.hidden)void trackOpen();});
}
