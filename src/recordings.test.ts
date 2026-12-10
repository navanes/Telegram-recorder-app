import {test} from 'node:test';
import assert from 'node:assert/strict';
import {indexedDB} from 'fake-indexeddb';
import {createRecordingLibrary} from './recordings';
import {createDraftStore,type Draft} from './storage';
const draft=(name:string):Draft=>({mode:'audio',chunks:[],seconds:2,date:1,name,editor:{version:1,original:new Blob(['original']),output:new Blob([name]),history:[],selection:{start:0,end:0},caption:'caption',partialExport:false}});
test('keeps newest 20, updates entries without duplicates or changing creation order, and survives reopening',async()=>{
  const name=crypto.randomUUID(),library=createRecordingLibrary(indexedDB,name);
  for(let i=0;i<22;i++)await library.put({id:String(i),created:i,draft:draft('voice '+i)});
  assert.deepEqual((await library.list()).map(r=>r.id),Array.from({length:20},(_,i)=>String(21-i)));
  await library.put({id:'3',created:3,draft:draft('cleaned')});await library.close();
  const reopened=createRecordingLibrary(indexedDB,name),rows=await reopened.list();
  assert.equal(rows.length,20);assert.equal(rows[0].id,'21');
  const updated=rows.find(r=>r.id==='3')!;assert.equal(await updated.draft.editor!.output.text(),'cleaned');assert.equal(updated.draft.editor!.caption,'caption');
  await reopened.remove('3');assert.equal((await reopened.list()).some(r=>r.id==='3'),false);await reopened.close();
});
test('clearing recovery does not remove the recording library and video exports are retained',async()=>{
  const name=crypto.randomUUID(),library=createRecordingLibrary(indexedDB,name),recovery=createDraftStore(indexedDB,name+'-draft');
  const video=draft('video');video.mode='video';video.editor!.output=new Blob(['edited video'],{type:'video/mp4'});
  await recovery.save(video);await library.put({id:'video',created:1,draft:video});await recovery.save();
  assert.equal(await recovery.saved(),undefined);assert.equal((await library.list())[0].draft.mode,'video');assert.equal(await (await library.list())[0].draft.editor!.output.text(),'edited video');await library.close();await recovery.close();
});

test('startup archives recovery without reopening it, deduplicates reloads, and preserves unfinished parts',async()=>{
 const {archiveRecoveryDraft}=await import('./recordings');const library=createRecordingLibrary(indexedDB,crypto.randomUUID());
 const completed={...draft('finished'),date:123};
 await archiveRecoveryDraft(library,completed);await archiveRecoveryDraft(library,completed);
 assert.equal((await library.list()).length,1);assert.equal((await library.list())[0].id,'recovered-123');
 const unfinished:Draft={mode:'audio',chunks:[new Blob(['partial'])],segments:[new Blob(['completed part'])],date:456,seconds:3};
 await archiveRecoveryDraft(library,unfinished);const row=(await library.list())[0];assert.equal(row.draft.editor,undefined);assert.equal(await row.draft.chunks[0].text(),'partial');assert.equal(row.draft.segments!.length,1);
 await archiveRecoveryDraft(library,{...completed,recordingId:'deleted',retainInLibrary:false});assert.equal((await library.list()).length,2);await library.close();
});
