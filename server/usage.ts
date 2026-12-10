export interface StatsSql {
  exec(query:string,...bindings:(string|number|null)[]):{toArray():Record<string,unknown>[]};
}
export class UsageStats {
  private sql:StatsSql;
  constructor(ctx:{storage:{sql:StatsSql}}){
    this.sql=ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS people (key TEXT PRIMARY KEY, recorder INTEGER NOT NULL DEFAULT 0, bot INTEGER NOT NULL DEFAULT 0)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS days (day TEXT NOT NULL, key TEXT NOT NULL, recorder INTEGER NOT NULL DEFAULT 0, bot INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day,key))');
    this.sql.exec('CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
    this.sql.exec('INSERT OR IGNORE INTO metadata(key,value) VALUES (?,?)','since',new Date().toISOString());
    this.sql.exec('INSERT OR IGNORE INTO metadata(key,value) VALUES (?,?)','salt',crypto.randomUUID()+crypto.randomUUID());
  }
  private async personKey(id:number){
    const salt=String(this.sql.exec('SELECT value FROM metadata WHERE key=?','salt').toArray()[0].value);
    const encoder=new TextEncoder();
    const key=await crypto.subtle.importKey('raw',encoder.encode(salt),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const hash=new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(`recorder-user:${id}`)));
    return [...hash].map(v=>v.toString(16).padStart(2,'0')).join('');
  }
  async fetch(request:Request){
    const path=new URL(request.url).pathname;
    if(path==='/event'&&request.method==='POST'){
      const event=await request.json() as {userId:number;kind:string;day:string};
      if(!Number.isSafeInteger(event.userId)||event.userId<=0||!['recorder','bot'].includes(event.kind)||!/^\d{4}-\d{2}-\d{2}$/.test(event.day))return Response.json({error:'Invalid usage event'},{status:400});
      const key=await this.personKey(event.userId),recorder=event.kind==='recorder'?1:0,bot=event.kind==='bot'?1:0;
      this.sql.exec('INSERT INTO people(key,recorder,bot) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET recorder=MAX(recorder,excluded.recorder),bot=MAX(bot,excluded.bot)',key,recorder,bot);
      this.sql.exec('INSERT INTO days(day,key,recorder,bot) VALUES (?,?,?,?) ON CONFLICT(day,key) DO UPDATE SET recorder=MAX(recorder,excluded.recorder),bot=MAX(bot,excluded.bot)',event.day,key,recorder,bot);
      const cutoff=new Date(`${event.day}T00:00:00Z`);cutoff.setUTCDate(cutoff.getUTCDate()-29);
      this.sql.exec('DELETE FROM days WHERE day<?',cutoff.toISOString().slice(0,10));
      return Response.json({counted:true});
    }
    if(path==='/summary'){
      const day=new URL(request.url).searchParams.get('day')??new Date().toISOString().slice(0,10);
      const week=new Date(`${day}T00:00:00Z`);week.setUTCDate(week.getUTCDate()-6);
      const month=new Date(`${day}T00:00:00Z`);month.setUTCDate(month.getUTCDate()-29);
      const totals=this.sql.exec('SELECT COUNT(*) AS people,COALESCE(SUM(recorder),0) AS recorder,COALESCE(SUM(bot),0) AS bot,COALESCE(SUM(CASE WHEN bot=1 AND recorder=0 THEN 1 ELSE 0 END),0) AS botOnly FROM people').toArray()[0];
      const count=(since:string)=>Number(this.sql.exec('SELECT COUNT(DISTINCT key) AS count FROM days WHERE day>=? AND day<=? AND recorder=1',since,day).toArray()[0].count);
      return Response.json({since:this.sql.exec('SELECT value FROM metadata WHERE key=?','since').toArray()[0].value,timezone:'UTC',totalPeople:Number(totals.people),recorderUsers:Number(totals.recorder),botStarters:Number(totals.bot),botOnly:Number(totals.botOnly),today:count(day),last7Days:count(week.toISOString().slice(0,10)),last30Days:count(month.toISOString().slice(0,10))});
    }
    return Response.json({error:'Not found'},{status:404});
  }
}
export interface UsageBinding {idFromName(name:string):unknown;get(id:unknown):{fetch(request:Request):Promise<Response>}}
export function usageObject(binding:UsageBinding){return binding.get(binding.idFromName('telegram-recorder-usage-v1'));}
export async function countUsage(binding:UsageBinding,userId:number,kind:'recorder'|'bot',day=new Date().toISOString().slice(0,10)){
  const response=await usageObject(binding).fetch(new Request('https://usage.internal/event',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId,kind,day})}));
  if(!response.ok)throw new Error('Usage counter unavailable');
}
