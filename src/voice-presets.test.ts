import {test} from 'node:test';
import assert from 'node:assert/strict';
import {processVoiceEffect,renderPitchFormants} from './voice-effect-engine';
import {VOICE_EFFECTS,EFFECT_SETTINGS,effectPitch,isVoiceEffect} from './voice-effects';
import {prepareVoiceEffect,replayEdits,replayEditsAsync,withoutVoiceEffects,type AppliedEdit} from './edit-session';
import {editorSnapshot,isEditorDraft} from './draft';
const rate=16000;
const tone=(hz:number,seconds=1,sr=rate)=>Float32Array.from({length:Math.round(seconds*sr)},(_,i)=>.25*Math.sin(2*Math.PI*hz*i/sr));
function fundamental(data:Float32Array,sr:number,low:number,high:number){
 let best=0,frequency=0;
 const a=Math.round(data.length*.2),b=Math.round(data.length*.8);
 for(let hz=low;hz<=high;hz++){
  const w=2*Math.PI*hz/sr,coefficient=2*Math.cos(w);let s1=0,s2=0;
  for(let i=a;i<b;i++){const s=data[i]+coefficient*s1-s2;s2=s1;s1=s;}
  const power=s1*s1+s2*s2-coefficient*s1*s2;if(power>best){best=power;frequency=hz;}
 }return frequency;
}
function buffer(data:Float32Array,sr=rate):AudioBuffer{return {length:data.length,duration:data.length/sr,sampleRate:sr,numberOfChannels:1,getChannelData:()=>data,copyToChannel:(source:Float32Array)=>data.set(source)} as unknown as AudioBuffer;}
const ctx={createBuffer:(_channels:number,length:number,sr:number)=>buffer(new Float32Array(length),sr)} as unknown as BaseAudioContext;
const render=async(_ctx:BaseAudioContext,input:AudioBuffer,effect:keyof typeof VOICE_EFFECTS)=>buffer((await processVoiceEffect([input.getChannelData(0)],input.sampleRate,effect))[0],input.sampleRate);
test('menu offers only the three new presets; Villain lowers pitch by five semitones; Wacky varies pitch smoothly',()=>{
 assert.deepEqual(Object.keys(VOICE_EFFECTS),['trickster','wacky','villain-v2']);
 assert.equal(isVoiceEffect('helium'),false);assert.equal(EFFECT_SETTINGS['villain-v2'].semitones,-5);
 const values=Array.from({length:200},(_,i)=>effectPitch('wacky',i*.01));
 assert.ok(Math.max(...values)-Math.min(...values)>.8);assert.ok(values.every((x,i)=>!i||Math.abs(x-values[i-1])<.08));
});
test('real WASM engine shifts fundamental independently of duration and preserves input for every preset',async()=>{
 const input=tone(200),copy=input.slice();
 for(const effect of Object.keys(VOICE_EFFECTS) as (keyof typeof VOICE_EFFECTS)[]){
  const [out]=await processVoiceEffect([input],rate,effect);assert.equal(out.length,input.length);assert.ok(out.every(x=>Number.isFinite(x)&&Math.abs(x)<=.97001));
  const hz=fundamental(out,rate,100,300);
  const expected=200*2**(EFFECT_SETTINGS[effect].semitones/12);
  assert.ok(Math.abs(hz-expected)<(effect==='wacky'?10:3),`${effect} ${hz} expected ${expected}`);
 }
 assert.deepEqual(input,copy);
});
test('offline latency is compensated at start, middle and end, with stereo and common mobile sample rates',async()=>{
 for(const sr of [16000,44100,48000]){
  const input=new Float32Array(sr);for(const t of [.03,.5,.97])input[Math.round(sr*t)]=.4;
  const output=await processVoiceEffect([input,input.slice()],sr,'trickster');
  assert.equal(output.length,2);assert.equal(output[0].length,input.length);let difference=0,energy=0;for(let i=0;i<input.length;i++){difference+=(output[0][i]-output[1][i])**2;energy+=output[0][i]**2;}assert.ok(difference/energy<1e-4,'stereo processing keeps matched channels within 1% RMS');
  for(const t of [.03,.5,.97]){
   const at=Math.round(sr*t);let peak=at;
   for(let i=at-100;i<at+100;i++)if(Math.abs(output[0][i])>Math.abs(output[0][peak]))peak=i;
   assert.ok(Math.abs(peak-at)<=5,`${sr} Hz: transient moved ${peak-at} samples`);assert.ok(Math.abs(output[0][peak])>.01);
  }
 }
});
test('formant controls reshape a vowel envelope without shifting its fundamental',async()=>{
 // A voiced vowel with harmonics shaped by two broad vocal tract resonances.
 const vowel=Float32Array.from({length:rate},(_,i)=>{let sum=0;for(let k=1;k<=25;k++){const hz=k*120,amp=.1*(Math.exp(-(((hz-600)/200)**2))+.6*Math.exp(-(((hz-1500)/260)**2)));sum+=amp*Math.sin(2*Math.PI*hz*i/rate);}return sum;});
 const [plain]=await renderPitchFormants([vowel],rate,{semitones:0,formants:0,bassDb:0});
 const [shifted]=await renderPitchFormants([vowel],rate,{semitones:0,formants:3,bassDb:0});
 const peakA=fundamental(plain,rate,400,900),peakB=fundamental(shifted,rate,400,1000);
 assert.ok(peakB>peakA,`resonance should move upwards: ${peakA} -> ${peakB}`);
 // Fundamental is tracked separately using autocorrelation over the signal.
 let error=0,energy=0;const period=Math.round(rate/120);
 for(let i=4000;i<10000;i++){error+=(shifted[i]-shifted[i+period])**2;energy+=shifted[i]**2;}
 assert.ok(error/energy<.1,'formant shift preserves the harmonic period');
});
test('silence, short files and overload remain finite without clipping',async()=>{
 for(const effect of Object.keys(VOICE_EFFECTS) as (keyof typeof VOICE_EFFECTS)[]){
  const [silent]=await processVoiceEffect([new Float32Array(rate)],rate,effect);assert.ok(silent.every(x=>Math.abs(x)<1e-8));
  const [tiny]=await processVoiceEffect([new Float32Array([.8])],rate,effect);assert.equal(tiny.length,1);assert.ok(tiny.every(Number.isFinite));
  const [hot]=await processVoiceEffect([Float32Array.from(tone(100),x=>x*10)],rate,effect);assert.ok(hot.every(x=>Number.isFinite(x)&&Math.abs(x)<=.97001));
 }
});
test('switching presets never stacks processing and preserves censorship, trims, original and saved history',async()=>{
 const original=buffer(tone(180)),copy=original.getChannelData(0).slice();
 const edits:AppliedEdit[]=[{kind:'mute',range:{start:.3,end:.4}},{kind:'beep',range:{start:.6,end:.7}},{kind:'trim',range:{start:.1,end:.9}}];
 const first=await prepareVoiceEffect(ctx,original,edits,'trickster',render);
 const switched=await prepareVoiceEffect(ctx,original,first.history,'villain-v2',render);
 const direct=await prepareVoiceEffect(ctx,original,edits,'villain-v2',render);
 assert.deepEqual(switched.buffer.getChannelData(0),direct.buffer.getChannelData(0));
 assert.equal(switched.history.filter(e=>e.kind.startsWith('fx-')).length,1);
 assert.ok(switched.buffer.getChannelData(0).slice(3200,4800).every(x=>x===0));
 const dry=replayEdits(ctx,original,edits);
 assert.deepEqual(switched.buffer.getChannelData(0).slice(8000,9600),dry.getChannelData(0).slice(8000,9600));
 const undone=replayEdits(ctx,original,withoutVoiceEffects(switched.history));assert.deepEqual(undone.getChannelData(0),dry.getChannelData(0));
 const replayed=await replayEditsAsync(ctx,original,switched.history,render);assert.deepEqual(replayed.getChannelData(0),switched.buffer.getChannelData(0));
 assert.deepEqual(original.getChannelData(0),copy);
 assert.ok(isEditorDraft(editorSnapshot({original:new Blob(['dry']),output:new Blob(['wet']),history:switched.history,selection:{start:0,end:0},caption:'',partialExport:false})));
});
