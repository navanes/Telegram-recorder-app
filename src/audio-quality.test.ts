import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AudioQualityMonitor,type QualityWarning} from './audio-quality';
import {setupQualityAlerts,readMicWaveform} from './quality-alerts';
function feed(m:AudioQualityMonitor,from:number,to:number,level:number,rate?:number){
  const warnings:QualityWarning[]=[];const samples=new Float32Array(256).fill(level);
  for(let now=from;now<=to;now+=100){const warning=m.sample(samples,now,{sampleRate:rate});if(warning)warnings.push(warning);}
  return warnings;
}
test('normal input and short intentional pauses do not raise warnings',()=>{
  const monitor=new AudioQualityMonitor();monitor.reset(0);
  assert.deepEqual(feed(monitor,0,5000,.03,48000),[]);assert.deepEqual(feed(monitor,5100,10000,0,48000),[]);assert.deepEqual(feed(monitor,10100,15000,.03,48000),[]);
});
test('sustained near-silence gives spaced reminders rather than going permanently silent',()=>{
  const monitor=new AudioQualityMonitor();monitor.reset(0);const warnings=feed(monitor,0,80000,0,48000);
  assert.equal(warnings.length,4);assert.ok(warnings.every(warning=>warning.kind==='quiet'));assert.match(warnings[0].message,/If you’re speaking/);
});
test('a sustained relative level drop and near-maximum samples produce advisory warnings',()=>{
  const monitor=new AudioQualityMonitor();monitor.reset(0);feed(monitor,0,4000,.12,48000);
  assert.equal(feed(monitor,4100,8000,.009,48000)[0]?.kind,'level-drop');
  monitor.reset(0);assert.equal(feed(monitor,0,6000,.999,48000)[0]?.kind,'loud');
});
test('low or reduced reported sample rate warns, but unknown settings do not imply Bluetooth failure',()=>{
  const monitor=new AudioQualityMonitor();monitor.reset(0);assert.equal(feed(monitor,0,5000,.03,16000)[0]?.kind,'input-format');
  monitor.reset(0);assert.deepEqual(feed(monitor,0,5000,.03),[]);
  monitor.reset(0);feed(monitor,0,5000,.03,48000);assert.equal(feed(monitor,5100,8000,.03,24000)[0]?.kind,'input-format');
});
test('different quality problems remain visible and a recovered signal can warn about a later problem',()=>{
  const monitor=new AudioQualityMonitor();monitor.reset(0);assert.equal(feed(monitor,0,10000,0,48000).length,1);
  assert.equal(feed(monitor,10100,15000,.999,48000)[0]?.kind,'loud');
  feed(monitor,15100,60000,.03,48000);assert.equal(feed(monitor,60100,70000,0,48000).length,1);
});
test('a new resumed segment gets a fresh grace period and invalid diagnostic samples are ignored',()=>{
  const monitor=new AudioQualityMonitor();monitor.reset(100000);assert.deepEqual(feed(monitor,100000,104000,0,48000),[]);
  assert.equal(monitor.sample(new Float32Array([NaN,Infinity]),110000),undefined);
});
class Element {
  checked=false;hidden=false;textContent='';value=0;onclick:(()=>void)|null=null;onchange:(()=>void)|null=null;
  focus(){throw new Error('Quality popup must not take focus');}
}
function fixture(){
  const enabled=new Element(),popup=new Element(),title=new Element(),message=new Element(),dismiss=new Element(),status=new Element(),level=new Element(),inputName=new Element(),testButton=new Element();const values=new Map<string,string>();
  const alerts=setupQualityAlerts({enabled:enabled as unknown as HTMLInputElement,popup:popup as unknown as HTMLElement,title:title as unknown as HTMLElement,message:message as unknown as HTMLElement,dismiss:dismiss as unknown as HTMLButtonElement,status:status as unknown as HTMLElement,level:level as unknown as HTMLMeterElement,inputName:inputName as unknown as HTMLElement,test:testButton as unknown as HTMLButtonElement,storage:{getItem:key=>values.get(key)??null,setItem:(key,v)=>{values.set(key,v);}}});
  return {enabled,popup,title,message,dismiss,status,level,inputName,testButton,values,alerts};
}
test('popup is non-modal, dismissible, says recording continues, and preference can disable alerts immediately',()=>{
  const f=fixture();const analyser={fftSize:32,getFloatTimeDomainData:(data:Float32Array)=>{data.fill(0);}} as unknown as AnalyserNode;
  f.alerts.setRecording(true);const start=performance.now();for(let i=0;i<=100;i++)f.alerts.sample(analyser,start+i*100);
  assert.equal(f.popup.hidden,false);assert.match(f.message.textContent,/Recording is still running/);
  f.dismiss.onclick!();assert.equal(f.popup.hidden,true);
  f.enabled.checked=false;f.enabled.onchange!();assert.equal(f.values.get('note-studio.quality-warnings'),'false');
  f.alerts.sample(analyser,start+90000);assert.equal(f.popup.hidden,true);f.alerts.setRecording(false);
});
test('diagnostic failures never propagate into recorder actions and paused recording clears the popup',()=>{
  const f=fixture();f.alerts.setRecording(true);
  assert.doesNotThrow(()=>f.alerts.sample({fftSize:32,getFloatTimeDomainData:()=>{throw new Error('unsupported')}} as unknown as AnalyserNode,performance.now()));
  f.alerts.setRecording(false);assert.equal(f.popup.hidden,true);
});

test('a drop from an ordinary quiet microphone baseline warns even with brief speech fluctuations',()=>{
  const monitor=new AudioQualityMonitor();monitor.reset(0);feed(monitor,0,4000,.01,48000);
  const results:QualityWarning[]=[];
  for(let now=4100;now<=8000;now+=100){const warning=monitor.sample(new Float32Array(256).fill(now%500===0?.009:.0023),now,{sampleRate:48000});if(warning)results.push(warning);}
  assert.equal(results[0]?.kind,'level-drop');
});
test('an initial headset sample-rate advisory does not suppress a later real signal-level drop',()=>{
  const monitor=new AudioQualityMonitor();monitor.reset(0);assert.equal(feed(monitor,0,4000,.02,16000)[0]?.kind,'input-format');
  assert.equal(feed(monitor,4100,7000,.004,16000)[0]?.kind,'level-drop');
});
test('older analyser implementations can supply byte samples when float reads fail',()=>{
  const target=new Float32Array(4),bytes=new Uint8Array(4);
  readMicWaveform({getFloatTimeDomainData:()=>{throw new Error('not supported');},getByteTimeDomainData:(out:Uint8Array)=>out.set([128,192,64,128])} as unknown as AnalyserNode,target,bytes);
  assert.deepEqual(Array.from(target),[0,.5,-.5,0]);
});
test('test popup and live diagnostic status reveal whether rendering and microphone analysis work',()=>{
  const f=fixture();f.testButton.onclick!();assert.equal(f.popup.hidden,false);assert.match(f.title.textContent,/Test warning/);assert.match(f.message.textContent,/does not start or stop recording/);f.dismiss.onclick!();
  f.alerts.bindStream({getAudioTracks:()=>[{label:'Test headset',getSettings:()=>{throw new Error('unavailable');}}]} as unknown as MediaStream);
  assert.match(f.inputName.textContent,/Test headset/);f.alerts.setRecording(true);const start=performance.now();
  const analyser={fftSize:32,getFloatTimeDomainData:(data:Float32Array)=>{data.fill(0);}} as unknown as AnalyserNode;
  for(let i=0;i<=100;i++)f.alerts.sample(analyser,start+i*100);
  assert.match(f.status.textContent,/Live mic level/);assert.equal(f.level.value,-70);assert.equal(f.popup.hidden,false);
  f.alerts.sample({fftSize:32} as AnalyserNode,start+11000);assert.match(f.status.textContent,/analysis is unavailable/);f.alerts.setRecording(false);
});

test('each fresh drop rearms after one second of recovery in the same recording, even within the old cooldown',()=>{
  const monitor=new AudioQualityMonitor();monitor.reset(0);feed(monitor,0,4000,.02,48000);
  assert.equal(feed(monitor,4100,6500,.004,48000)[0]?.kind,'level-drop');
  assert.deepEqual(feed(monitor,6600,7800,.02,48000),[]);
  assert.equal(feed(monitor,7900,10400,.004,48000)[0]?.kind,'level-drop');
  feed(monitor,10500,11800,.02,48000);
  assert.equal(feed(monitor,11900,14400,.004,48000)[0]?.kind,'level-drop');
});
test('a stable low headset sample rate does not generate ongoing reminder popups',()=>{
  const monitor=new AudioQualityMonitor();monitor.reset(0);
  const warnings=feed(monitor,0,80000,.03,16000);assert.equal(warnings.length,1);assert.equal(warnings[0].kind,'input-format');
});
