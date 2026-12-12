import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LEGACY_VOICE_EFFECTS as VOICE_EFFECTS,legacyVoiceEffectSamples as voiceEffectSamples} from './legacy-voice-effects';
import {editBuffer} from './audio';
import {replayEdits,withoutVoiceEffects} from './edit-session';
import {editorSnapshot,isEditorDraft} from './draft';
const rate=16000;
const source=Float32Array.from({length:rate},(_,i)=>.3*Math.sin(2*Math.PI*440*i/rate));
function make(data:Float32Array):AudioBuffer{return {length:data.length,duration:data.length/rate,sampleRate:rate,numberOfChannels:1,getChannelData:()=>data,copyToChannel:(x:Float32Array)=>data.set(x)} as unknown as AudioBuffer;}
const ctx={createBuffer:(_c:number,n:number)=>make(new Float32Array(n))} as unknown as BaseAudioContext;
function crossings(data:Float32Array){let n=0;for(let i=1;i<data.length;i++)if(data[i-1]<=0&&data[i]>0)n++;return n;}
test('effects alter pitch with fixed duration, bounded output and unchanged source',()=>{
 const original=source.slice();
 for(const effect of Object.keys(VOICE_EFFECTS) as (keyof typeof VOICE_EFFECTS)[]){
  const out=voiceEffectSamples(source,rate,effect);assert.equal(out.length,source.length);assert.ok(out.every(x=>Number.isFinite(x)&&Math.abs(x)<=1));assert.notDeepEqual(out,source);
  if(effect==='playful')assert.ok(crossings(out)>crossings(source)*1.1&&crossings(out)<crossings(source)*1.4);else if(effect==='helium')assert.ok(crossings(out)>crossings(source)*1.4);else if(effect!=='monster')assert.ok(crossings(out)<crossings(source)*.9);else {
   let best=0,frequency=0;for(let hz=200;hz<=500;hz++){let re=0,im=0;for(let i=2000;i<12000;i++){re+=out[i]*Math.cos(2*Math.PI*hz*i/rate);im+=out[i]*Math.sin(2*Math.PI*hz*i/rate);}const power=re*re+im*im;if(power>best){best=power;frequency=hz;}}
   assert.ok(frequency>230&&frequency<280,`Monster fundamental ${frequency} Hz`);
  }
 }
 assert.deepEqual(source,original);
});
test('silence stays silent and very short recordings remain finite',()=>{
 for(const effect of Object.keys(VOICE_EFFECTS) as (keyof typeof VOICE_EFFECTS)[]){assert.ok(voiceEffectSamples(new Float32Array(5000),rate,effect).every(x=>x===0));assert.ok(voiceEffectSamples(new Float32Array([.2]),rate,effect).every(Number.isFinite));}
});
test('effects replay, undo and survive saved editor validation with later mute boundaries intact',()=>{
 const original=make(source),effect={kind:'fx-helium' as const,range:{start:0,end:1}};
 const edited=replayEdits(ctx,original,[effect,{kind:'mute',range:{start:.3,end:.4}}]);
 assert.equal(edited.length,source.length);assert.ok(edited.getChannelData(0).slice(4800,6400).every(x=>x===0));
 assert.deepEqual(replayEdits(ctx,original,[effect]).getChannelData(0),editBuffer(ctx,original,0,1,'fx-helium').getChannelData(0));
 assert.equal(replayEdits(ctx,original,[]),original);
 const draft=editorSnapshot({original:new Blob(['original']),output:new Blob(['effect']),history:[effect],selection:{start:0,end:0},caption:'',partialExport:false,activeAction:'fx-helium'});
 assert.ok(isEditorDraft(draft));assert.equal(isEditorDraft({...draft,history:[{...effect,kind:'fx-unknown'}]}),false);
});

test('revert removes stacked voice effects while preserving trims, mutes and beep output exactly',()=>{
 const original=make(source);
 const edits=[{kind:'fx-playful' as const,range:{start:0,end:1}},{kind:'trim' as const,range:{start:.1,end:.9}},{kind:'mute' as const,range:{start:.2,end:.3}},{kind:'fx-monster' as const,range:{start:0,end:.8}},{kind:'beep' as const,range:{start:.4,end:.5}}];
 const next=withoutVoiceEffects(edits);assert.deepEqual(next.map(e=>e.kind),['trim','mute','beep']);assert.equal(edits.length,5);
 assert.deepEqual(replayEdits(ctx,original,next).getChannelData(0),replayEdits(ctx,original,[edits[1],edits[2],edits[4]]).getChannelData(0));
});

test('high voice effects preserve isolated transients without echo copies and leave silent tails silent',()=>{
 const impulse=new Float32Array(rate);impulse[rate/2]=.7;
 for(const effect of ['playful','helium'] as const){
  assert.deepEqual(voiceEffectSamples(impulse,rate,effect),impulse);
  const speech=new Float32Array(rate*2);speech.set(source);
  const out=voiceEffectSamples(speech,rate,effect);
  assert.ok(out.slice(rate+Math.round(rate*.1)).every(x=>x===0));
 }
});
