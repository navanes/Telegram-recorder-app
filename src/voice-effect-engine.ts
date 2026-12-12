import createCore from './vendor/signalsmith-core.mjs';
import {EFFECT_SETTINGS,effectPitch,type VoiceEffect} from './voice-effects';
// One engine instance per render, isolated in a worker in production. No shared
// mutable WASM instance: concurrent previews/tests cannot overwrite each other.
export async function processVoiceEffect(channels:Float32Array[],rate:number,effect:VoiceEffect){
 return renderPitchFormants(channels,rate,{...EFFECT_SETTINGS[effect],pitchAt:time=>effectPitch(effect,time)});
}
export interface VoiceStyle {semitones:number;formants:number;bassDb:number;pitchAt?:(time:number)=>number}
export async function renderPitchFormants(channels:Float32Array[],rate:number,settings:VoiceStyle){
 if(!channels.length||!channels[0].length||!Number.isFinite(rate)||rate<8000||rate>192000||channels.some(c=>c.length!==channels[0].length))throw Error('Unsupported audio data for voice effects.');
 const engine=await createCore(),block=256,length=channels[0].length;
 engine._presetDefault(channels.length,rate);
 engine._setFormantSemitones(settings.formants,true);
 engine._setFormantBase(0);
 const latency=engine._inputLatency()+engine._outputLatency();
 const pointer=engine._setBuffers(channels.length,block);
 engine._reset();
 const output=channels.map(()=>new Float32Array(length));
 for(let offset=0;offset<length+latency;offset+=block){
  engine._setTransposeSemitones(settings.pitchAt?.(Math.max(0,offset-latency)/rate)??settings.semitones,8000/rate);
  let memory=engine.HEAP8.buffer;
  for(let c=0;c<channels.length;c++){
   const buffer=new Float32Array(memory,pointer+c*block*4,block);buffer.fill(0);buffer.set(channels[c].subarray(offset,offset+block));
  }
  engine._process(block,block);memory=engine.HEAP8.buffer;
  for(let c=0;c<channels.length;c++){
   const buffer=new Float32Array(memory,pointer+(c+channels.length)*block*4,block);
   const start=Math.max(0,latency-offset),end=Math.min(block,length+latency-offset);
   if(end>start)output[c].set(buffer.subarray(start,end),offset+start-latency);
  }
 }
 // Subtle bass enhancement; no distortion, ring modulation or echo layers.
 if(settings.bassDb){const gain=10**(settings.bassDb/20)-1,alpha=1-Math.exp(-2*Math.PI*180/rate);for(const channel of output){let low=0;for(let i=0;i<length;i++){low+=alpha*(channel[i]-low);channel[i]+=gain*low;}}}
 // Linked peak gain preserves channel balance and avoids hard-clipping.
 let peak=0;for(const channel of output)for(const sample of channel){if(!Number.isFinite(sample))throw Error('Voice effect returned invalid audio.');peak=Math.max(peak,Math.abs(sample));}
 if(peak>.97){const gain=.97/peak;for(const channel of output)for(let i=0;i<length;i++)channel[i]*=gain;}
 return output;
}
