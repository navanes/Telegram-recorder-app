import {test} from 'node:test';
import assert from 'node:assert/strict';
import {replayEdits,type AppliedEdit} from './edit-session';

function buffer(data:Float32Array,rate=100):AudioBuffer{
  return {length:data.length,sampleRate:rate,numberOfChannels:1,duration:data.length/rate,getChannelData:()=>data,copyToChannel:(input:Float32Array)=>data.set(input)} as unknown as AudioBuffer;
}
const ctx={createBuffer:(_channels:number,length:number,rate:number)=>buffer(new Float32Array(length),rate)} as unknown as BaseAudioContext;

test('multiple separate beeps, mute and delete accumulate; repeated undo restores every preceding state',()=>{
  const original=buffer(new Float32Array(1000).fill(.5));
  const edits:AppliedEdit[]=[{kind:'beep',range:{start:1,end:2}},{kind:'mute',range:{start:3,end:4}},{kind:'beep',range:{start:5,end:6}},{kind:'delete',range:{start:7,end:8}}];
  const result=replayEdits(ctx,original,edits);
  assert.equal(result.length,900);
  assert.notDeepEqual(result.getChannelData(0).slice(100,200),original.getChannelData(0).slice(100,200));
  assert.ok(result.getChannelData(0).slice(300,400).every(s=>s===0));
  assert.notDeepEqual(result.getChannelData(0).slice(500,600),original.getChannelData(0).slice(500,600));
  for(const count of [3,2,1,0]){
    const restored=replayEdits(ctx,original,edits.slice(0,count));
    assert.equal(restored.length,1000);
    if(count<3)assert.ok(restored.getChannelData(0).slice(500,600).every(s=>s===.5));
    if(count<2)assert.ok(restored.getChannelData(0).slice(300,400).every(s=>s===.5));
    if(count===0)assert.deepEqual(restored.getChannelData(0),original.getChannelData(0));
  }
  assert.ok(original.getChannelData(0).every(s=>s===.5));
});
test('edits after a delete refer to the shortened timeline and undo restores cut content',()=>{
  const original=buffer(Float32Array.from({length:1000},(_,i)=>i/1000));
  const cut:AppliedEdit={kind:'delete',range:{start:1,end:2}};
  const muted:AppliedEdit={kind:'mute',range:{start:2,end:3}};
  const result=replayEdits(ctx,original,[cut,muted]);
  assert.equal(result.length,900);assert.ok(result.getChannelData(0).slice(200,300).every(s=>s===0));
  assert.deepEqual(result.getChannelData(0).slice(300),original.getChannelData(0).slice(400));
  const undo=replayEdits(ctx,original,[cut]);assert.deepEqual(undo.getChannelData(0).slice(200,300),original.getChannelData(0).slice(300,400));
});

test('trim after mute replays and undo restores the removed beginning and end',()=>{
 const original=buffer(new Float32Array(1000).fill(.5));
 const edits:AppliedEdit[]=[{kind:'mute',range:{start:2,end:3}},{kind:'trim',range:{start:1,end:5}}];
 const result=replayEdits(ctx,original,edits);
 assert.equal(result.length,400);assert.ok(result.getChannelData(0).slice(100,200).every(x=>x===0));
 const undo=replayEdits(ctx,original,edits.slice(0,-1));assert.equal(undo.length,1000);
 assert.ok(undo.getChannelData(0).slice(0,200).every(x=>x===.5));
});
