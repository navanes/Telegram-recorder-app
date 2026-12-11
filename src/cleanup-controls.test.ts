import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cleanupAvailability,suggestedNoiseRange,usableNoiseRange,noiseReductionDb} from './cleanup-controls';
test('cleanup enables after Stop; comparison requires an edit and applied cleanup cannot stack',()=>{
 const stopped={recording:false,busy:false,audio:true,decoded:true,original:true,edited:false,applied:false};
 assert.deepEqual(cleanupAvailability(stopped),{clean:true,compare:false});
 assert.equal(cleanupAvailability({...stopped,edited:true}).compare,true);
 assert.equal(cleanupAvailability({...stopped,applied:true}).clean,false);
 for(const state of [{...stopped,recording:true},{...stopped,busy:true},{...stopped,audio:false}])assert.deepEqual(cleanupAvailability(state),{clean:false,compare:false});
 assert.equal(cleanupAvailability({...stopped,decoded:false}).clean,false);
});
test('empty and short ranges trigger a usable quiet-section suggestion',()=>{
 const rate=16000,input=new Float32Array(rate).fill(.5);input.fill(.02,8000,14000);
 const range=suggestedNoiseRange(input,rate);
 assert.ok(range.start>=.5);assert.ok(range.end<=14000/rate);assert.ok(usableNoiseRange(range,1,rate));
 assert.equal(usableNoiseRange({start:0,end:0},1,rate),false);
 assert.equal(usableNoiseRange({start:0,end:.01},1,rate),false);
 assert.throws(()=>suggestedNoiseRange(new Float32Array(20),rate),/at least/);
});

test('noise sample feedback distinguishes attenuation from unchanged audio',()=>{
 const make=(value:number)=>({sampleRate:100,numberOfChannels:1,getChannelData:()=>new Float32Array(100).fill(value)}) as unknown as AudioBuffer;
 assert.ok(Math.abs(noiseReductionDb(make(.1),make(.05),0,1)-6.0206)<.001);
 assert.equal(noiseReductionDb(make(.1),make(.1),0,1),0);
 assert.equal(noiseReductionDb(make(0),make(0),0,1),0);
});
