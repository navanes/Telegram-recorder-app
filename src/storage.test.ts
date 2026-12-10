import {test} from 'node:test';
import assert from 'node:assert/strict';
import {indexedDB} from 'fake-indexeddb';
import {createDraftStore,type Draft} from './storage';
import {editorSnapshot,isEditorDraft} from './draft';
import {replayEdits,type AppliedEdit} from './edit-session';
import {wav} from './audio';

function buffer(data:Float32Array,rate=100):AudioBuffer{
  return {length:data.length,sampleRate:rate,numberOfChannels:1,duration:data.length/rate,getChannelData:()=>data,copyToChannel:(input:Float32Array)=>data.set(input)} as unknown as AudioBuffer;
}
const ctx={createBuffer:(_channels:number,length:number,rate:number)=>buffer(new Float32Array(length),rate)} as unknown as BaseAudioContext;
function draft():Draft{
  const source=buffer(new Float32Array(1000).fill(.5));
  const history:AppliedEdit[]=[{kind:'mute',range:{start:1,end:2}},{kind:'mute',range:{start:3,end:4}},{kind:'beep',range:{start:5,end:6}}];
  const original=wav(source),output=wav(replayEdits(ctx,source,history));
  return {mode:'audio',chunks:[],segments:[original],seconds:10,date:Date.now(),name:'Saved interview',editor:editorSnapshot({original,output,history,selection:{start:5,end:6},caption:'My caption\nSecond line',activeAction:'beep',partialExport:false})};
}

test('closing/reopening IndexedDB retains two mutes, one beep, edited bytes, undo history, selection, name and caption',async()=>{
  const name='edited-recovery-'+crypto.randomUUID();const first=createDraftStore(indexedDB,name);const input=draft();await first.save(input);await first.close();
  const reopened=createDraftStore(indexedDB,name);const restored=(await reopened.saved())!;assert.ok(isEditorDraft(restored.editor));
  assert.equal(restored.name,'Saved interview');assert.equal(restored.editor.caption,'My caption\nSecond line');assert.equal(restored.editor.activeAction,'beep');assert.deepEqual(restored.editor.selection,{start:5,end:6});assert.equal(restored.editor.history.length,3);
  assert.deepEqual(await restored.editor.output.arrayBuffer(),await input.editor!.output.arrayBuffer());assert.notDeepEqual(await restored.editor.output.arrayBuffer(),await restored.editor.original.arrayBuffer());
  const view=new DataView(await restored.editor.output.arrayBuffer());
  for(const [a,b] of [[100,200],[300,400]])for(let i=a;i<b;i++)assert.equal(view.getInt16(44+i*2,true),0);
  assert.notEqual(view.getInt16(44+501*2,true),0);assert.notEqual(view.getInt16(44+700*2,true),0);
  const undo=replayEdits(ctx,buffer(new Float32Array(1000).fill(.5)),restored.editor.history.slice(0,-1));assert.ok(undo.getChannelData(0).slice(500,600).every(s=>s===.5));assert.ok(undo.getChannelData(0).slice(100,200).every(s=>s===0));
  await reopened.close();
});
test('Undo and Discard updates replace the saved version instead of resurrecting previous edits',async()=>{
  const name='undo-recovery-'+crypto.randomUUID();const store=createDraftStore(indexedDB,name);const current=draft();await store.save(current);
  current.editor!.history.pop();await store.save(current);assert.equal((await store.saved())!.editor!.history.length,2);
  current.editor!.history=[];current.editor!.output=current.editor!.original;await store.save(current);await store.close();
  const reopened=createDraftStore(indexedDB,name);const restored=(await reopened.saved())!;assert.equal(restored.editor!.history.length,0);assert.deepEqual(await restored.editor!.output.arrayBuffer(),await restored.editor!.original.arrayBuffer());await reopened.close();
});
test('clear removes the recording and edits, and a new recording cannot inherit an old edit snapshot',async()=>{
  const name='clear-recovery-'+crypto.randomUUID();const store=createDraftStore(indexedDB,name);await store.save(draft());await store.save();await store.close();
  const reopened=createDraftStore(indexedDB,name);assert.equal(await reopened.saved(),undefined);
  await reopened.save(draft());await reopened.save({mode:'audio',chunks:[new Blob(['new'])],seconds:1,date:Date.now()});assert.equal((await reopened.saved())!.editor,undefined);await reopened.close();
});
test('legacy recording-only drafts remain readable and snapshot capture is immune to later in-memory changes',async()=>{
  const name='legacy-recovery-'+crypto.randomUUID();const store=createDraftStore(indexedDB,name);const legacy:Draft={mode:'audio',chunks:[new Blob(['old'])],seconds:1,date:Date.now()};await store.save(legacy);assert.equal((await store.saved())!.editor,undefined);
  const current=draft(),snapshot=editorSnapshot(current.editor!);current.editor!.history[0].range.start=0;current.editor!.history.pop();current.editor!.selection.start=0;
  assert.equal(snapshot.history.length,3);assert.equal(snapshot.history[0].range.start,1);assert.equal(snapshot.selection.start,5);await store.close();
});
test('edited video can be restored from saved output without requiring a new camera capture or video render',async()=>{
  const name='video-recovery-'+crypto.randomUUID();const store=createDraftStore(indexedDB,name);const current=draft();current.mode='video';current.editor!.original=new Blob(['picture+original-audio'],{type:'video/webm'});current.editor!.output=new Blob(['picture+beeped-audio'],{type:'video/webm'});await store.save(current);await store.close();
  const reopened=createDraftStore(indexedDB,name);assert.equal(await (await reopened.saved())!.editor!.output.text(),'picture+beeped-audio');await reopened.close();
});
test('unavailable storage rejects rather than reporting a successful save',async()=>{
  const store=createDraftStore(undefined as unknown as IDBFactory);await assert.rejects(store.save(draft()));
});

test('continued recording retains edited baseline plus new parts in recovery and replaces its library identity',async()=>{
 const {createRecordingLibrary}=await import('./recordings');
 const name=crypto.randomUUID(),recovery=createDraftStore(indexedDB,name),library=createRecordingLibrary(indexedDB,name+'-library');
 const current=draft();current.recordingId='same-recording';current.created=100;
 await library.put({id:current.recordingId,created:100,draft:current});
 const baseline=current.editor!.output;
 const interrupted:Draft={...current,editor:undefined,segments:[baseline,new Blob(['new finished part'])],chunks:[new Blob(['latest chunk'])]};
 await recovery.save(interrupted);await recovery.close();
 const reopened=createDraftStore(indexedDB,name),restored=(await reopened.saved())!;
 assert.deepEqual(await restored.segments![0].arrayBuffer(),await baseline.arrayBuffer());
 assert.equal(await restored.segments![1].text(),'new finished part');assert.equal(await restored.chunks[0].text(),'latest chunk');
 current.editor!.output=new Blob(['combined edited base and appended audio']);current.editor!.history=[];
 await library.put({id:current.recordingId,created:100,draft:current});
 assert.equal((await library.list()).length,1);assert.equal((await library.list())[0].id,'same-recording');
 await reopened.close();await library.close();
});
