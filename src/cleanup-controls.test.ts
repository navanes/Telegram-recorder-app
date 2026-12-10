import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cleanupAvailability,suggestedNoiseRange,usableNoiseRange} from './cleanup-controls';
test('both cleanup buttons enable after Stop with decoded audio, even with no selection or edits',()=>{
 const stopped={recording:false,busy:false,audio:true,decoded:true,original:true};
 assert.deepEqual(cleanupAvailability(stopped),{clean:true,compare:true});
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
