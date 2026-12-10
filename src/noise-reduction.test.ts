import {test} from 'node:test';
import assert from 'node:assert/strict';
import {noiseConstraints,setupNoiseReduction} from './noise-reduction';

test('supported browsers receive explicit preferred On/Off without unrelated audio processing constraints',()=>{
  assert.deepEqual(noiseConstraints(true,{noiseSuppression:true}),{noiseSuppression:{ideal:true}});
  assert.deepEqual(noiseConstraints(false,{noiseSuppression:true}),{noiseSuppression:{ideal:false}});
  assert.equal(noiseConstraints(true,{}),true);
});
function fixture(supported=true,value:string|null=null){
  const input={checked:false,disabled:false,onchange:null as (()=>void)|null};const status={textContent:''};const values=new Map<string,string>();if(value!==null)values.set('note-studio.noise-reduction',value);
  const noise=setupNoiseReduction({input:input as unknown as HTMLInputElement,status:status as unknown as HTMLElement,supported:supported?{noiseSuppression:true}:{},storage:{getItem:key=>values.get(key)??null,setItem:(key,v)=>{values.set(key,v);}}});
  return {input,status,values,noise};
}
function stream(value?:boolean):MediaStream{return {getAudioTracks:()=>[{getSettings:()=>value===undefined?{}:{noiseSuppression:value}}]} as unknown as MediaStream;}
test('noise reduction defaults off, remembers the preference, and can be locked during capture',()=>{
  const f=fixture();assert.equal(f.input.checked,false);f.input.checked=true;f.input.onchange!();assert.equal(f.values.get('note-studio.noise-reduction'),'true');assert.equal(fixture(true,'true').input.checked,true);
  f.noise.update(true);assert.equal(f.input.disabled,true);f.noise.update(false);assert.equal(f.input.disabled,false);
});
test('unsupported devices keep normal capture available and show a useful capability message',()=>{
  const f=fixture(false,'true');assert.equal(f.input.disabled,true);assert.equal(f.noise.audio(),true);assert.match(f.status.textContent,/does not expose noise reduction/);f.noise.update(false);assert.equal(f.input.disabled,true);
});
test('actual microphone settings distinguish enabled, ignored and unverifiable requests',()=>{
  const f=fixture(true,'true');f.noise.inspect(stream(true));assert.match(f.status.textContent,/reports noise reduction enabled/);
  f.noise.inspect(stream(false));assert.match(f.status.textContent,/reports it disabled/);
  f.noise.inspect(stream());assert.match(f.status.textContent,/does not report its actual setting/);
  f.input.checked=false;f.input.onchange!();f.noise.inspect(stream(true));assert.match(f.status.textContent,/despite the Off preference/);
});
