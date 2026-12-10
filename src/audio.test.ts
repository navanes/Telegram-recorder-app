import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editSamples} from './audio';
test('beep changes only samples in the half-open selection',()=>{const source=Float32Array.from({length:100},(_,i)=>i/100);const result=editSamples(source,100,.2,.6,'beep');assert.deepEqual(result.slice(0,20),source.slice(0,20));assert.deepEqual(result.slice(60),source.slice(60));assert.notDeepEqual(result.slice(20,60),source.slice(20,60));assert.equal(source[25],.25);});
test('mute preserves length and exact outside boundaries',()=>{const source=new Float32Array(10).fill(.5);assert.deepEqual(Array.from(editSamples(source,10,.2,.5,'mute')),[.5,.5,0,0,0,.5,.5,.5,.5,.5]);});
test('delete splices only rounded selected boundaries',()=>{assert.deepEqual(Array.from(editSamples(Float32Array.from([0,1,2,3,4,5]),10,.11,.39,'delete')),[0,4,5]);});

test('independent audio parts join without missing samples or a synthetic call gap',async()=>{
  const {joinAudioBuffers}=await import('./audio');
  const create=(data:number[][])=>({sampleRate:10,length:data[0].length,numberOfChannels:data.length,getChannelData:(c:number)=>Float32Array.from(data[c])}) as AudioBuffer;
  const allocated:Float32Array[]=[];
  const ctx={createBuffer:(channels:number,length:number,rate:number)=>{
    for(let c=0;c<channels;c++)allocated[c]=new Float32Array(length);
    return {sampleRate:rate,length,numberOfChannels:channels,getChannelData:(c:number)=>allocated[c]} as AudioBuffer;
  }} as BaseAudioContext;
  const joined=joinAudioBuffers(ctx,[create([[1,2],[3,4]]),create([[5,6,7]])]);
  assert.deepEqual(Array.from(joined.getChannelData(0)),[1,2,5,6,7]);assert.deepEqual(Array.from(joined.getChannelData(1)),[3,4,5,6,7]);
});

test('trim keeps only the selected samples without changing the original',()=>{
 const source=Float32Array.from([0,.1,.2,.3,.4,.5]);
 assert.deepEqual(editSamples(source,10,.11,.39,'trim'),source.slice(1,4));
 assert.equal(source.length,6);
});
