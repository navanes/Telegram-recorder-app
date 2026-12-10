import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {UsageStats,type StatsSql} from './usage';

function setup(){
  const db=new DatabaseSync(':memory:');
  const sql:StatsSql={exec:(query,...params)=>({toArray:()=>db.prepare(query).all(...params) as Record<string,unknown>[]})};
  // The real Durable Object executes each SQL statement immediately. This shim
  // preserves that behavior while exposing the same cursor shape.
  const immediate:StatsSql={exec:(query,...params)=>{const rows=sql.exec(query,...params).toArray();return {toArray:()=>rows};}};
  const object=new UsageStats({storage:{sql:immediate}});
  const event=(userId:number,kind:string,day='2026-12-09')=>object.fetch(new Request('https://internal/event',{method:'POST',body:JSON.stringify({userId,kind,day})}));
  const summary=async()=>await (await object.fetch(new Request('https://internal/summary?day=2026-12-09'))).json() as Record<string,number>;
  return {db,event,summary};
}
test('repeated openings, webhook retries and repeated Start presses count each person once',async()=>{
  const f=setup();try{
    await f.event(1,'bot');await f.event(1,'bot');await f.event(2,'bot');await f.event(1,'recorder');await f.event(1,'recorder');
    const stats=await f.summary();assert.equal(stats.totalPeople,2);assert.equal(stats.recorderUsers,1);assert.equal(stats.botStarters,2);assert.equal(stats.botOnly,1);assert.equal(stats.today,1);
    await f.event(2,'recorder');assert.equal((await f.summary()).botOnly,0);
  }finally{f.db.close();}
});
test('daily, 7-day and 30-day recorder counts are distinct users in UTC windows',async()=>{
  const f=setup();try{
    await f.event(6,'recorder','2026-11-09');await f.event(1,'recorder','2026-11-10');await f.event(2,'recorder','2026-12-02');await f.event(3,'recorder','2026-12-03');await f.event(3,'recorder','2026-12-09');await f.event(4,'recorder','2026-12-09');await f.event(5,'bot','2026-12-09');
    const stats=await f.summary();assert.equal(stats.recorderUsers,5);assert.equal(stats.today,2);assert.equal(stats.last7Days,2);assert.equal(stats.last30Days,4);
    const keys=f.db.prepare('SELECT key FROM people').all();assert.ok(keys.every(row=>/^[a-f0-9]{64}$/.test(String(row.key))));
    assert.equal(f.db.prepare('SELECT COUNT(*) AS count FROM days WHERE day<?').get('2026-11-10')!.count,0);
  }finally{f.db.close();}
});
test('concurrent duplicate events do not inflate unique counts and invalid events are rejected',async()=>{
  const f=setup();try{
    await Promise.all(Array.from({length:10},()=>f.event(123,'recorder')));assert.equal((await f.summary()).recorderUsers,1);
    assert.equal((await f.event(-1,'recorder')).status,400);assert.equal((await f.event(123,'caption')).status,400);
    const columns=f.db.prepare('PRAGMA table_info(people)').all().map(row=>row.name);assert.deepEqual(columns,['key','recorder','bot']);
  }finally{f.db.close();}
});
