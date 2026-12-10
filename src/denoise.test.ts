import {test} from 'node:test';
import assert from 'node:assert/strict';
import {denoiseSamples} from './denoise';
import {editBuffer} from './audio';
import {replayEdits} from './edit-session';
import {isEditorDraft,editorSnapshot} from './draft';
const rate=16000;
const rms=(data:Float32Array)=>Math.sqrt(data.reduce((sum,x)=>sum+x*x,0)/data.length);
test('reduces stationary noise while preserving a stronger signal, duration and source samples',()=>{
  let seed=42;const random=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296*2-1;};
  const input=Float32Array.from({length:rate*2},(_,i)=>.035*random()+(i>=rate*.5?.35*Math.sin(2*Math.PI*440*i/rate):0));
  const original=input.slice(),out=denoiseSamples(input,rate,0,.4);
  assert.equal(out.length,input.length);assert.deepEqual(input,original);
  assert.ok(rms(out.slice(2048,6000))<rms(input.slice(2048,6000))*.55);
  assert.ok(rms(out.slice(rate,rate*2))>rms(input.slice(rate,rate*2))*.85);
  assert.ok(out.every(x=>Number.isFinite(x)&&Math.abs(x)<=1));
});
test('rejects silent and too-short profiles without changing the input',()=>{
  const input=new Float32Array(rate);
  assert.throws(()=>denoiseSamples(input,rate,0,.01),/at least/);
  assert.throws(()=>denoiseSamples(input,rate,0,.5),/silent/);
});
function buffer(data:Float32Array):AudioBuffer{return {length:data.length,sampleRate:rate,numberOfChannels:1,duration:data.length/rate,getChannelData:()=>data,copyToChannel:(source:Float32Array)=>data.set(source)} as unknown as AudioBuffer;}
const ctx={createBuffer:(_channels:number,length:number)=>buffer(new Float32Array(length))} as unknown as BaseAudioContext;
test('cleanup replays with later edits, supports undo, and survives draft validation',()=>{
  const original=buffer(Float32Array.from({length:rate},(_,i)=>.03*Math.sin(i*1.2)+(i>rate/2?.3*Math.sin(i*.2):0)));
  const cleanup={kind:'denoise' as const,range:{start:0,end:.3}};
  const clean=editBuffer(ctx,original,0,.3,'denoise');
  assert.deepEqual(replayEdits(ctx,original,[cleanup]).getChannelData(0),clean.getChannelData(0));
  assert.equal(replayEdits(ctx,original,[]),original);
  const muted=replayEdits(ctx,original,[cleanup,{kind:'mute',range:{start:.6,end:.7}}]);
  assert.ok(muted.getChannelData(0).slice(9600,11200).every(x=>x===0));
  assert.equal(isEditorDraft(editorSnapshot({original:new Blob(['original']),output:new Blob(['clean']),history:[cleanup],selection:{start:0,end:.3},caption:'',activeAction:'denoise',partialExport:false})),true);
});
