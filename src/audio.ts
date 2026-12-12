import {legacyVoiceEffectSamples,isLegacyVoiceEffect,type LegacyVoiceEffect} from './legacy-voice-effects';
import type {VoiceEffect} from './voice-effects';
import {denoiseSamples} from './denoise';
export type Edit = 'delete' | 'mute' | 'beep' | 'denoise' | 'trim' | `fx-${VoiceEffect | LegacyVoiceEffect}`;
export function editSamples(input: Float32Array, rate: number, start: number, end: number, kind: Edit): Float32Array {
  if(kind.startsWith('fx-')&&!isLegacyVoiceEffect(kind.slice(3)))throw new Error('This voice effect needs the offline WASM renderer.');
  if(kind.startsWith('fx-')&&isLegacyVoiceEffect(kind.slice(3))){
    const a=Math.max(0,Math.round(start*rate)),b=Math.min(input.length,Math.round(end*rate));
    const out=input.slice();out.set(legacyVoiceEffectSamples(input.slice(a,b),rate,kind.slice(3) as LegacyVoiceEffect),a);return out;
  }
  if(kind==='denoise')return denoiseSamples(input,rate,start,end);
  const a = Math.max(0, Math.min(input.length, Math.round(start * rate)));
  const b = Math.max(a, Math.min(input.length, Math.round(end * rate)));
  if(kind==='trim')return input.slice(a,b);
  if (kind === 'delete') { const out = new Float32Array(input.length - (b-a)); out.set(input.subarray(0,a)); out.set(input.subarray(b),a); return out; }
  const out = input.slice();
  for (let i=a; i<b; i++) out[i] = kind === 'mute' ? 0 : 0.22 * Math.sin(2*Math.PI*880*(i-a)/rate);
  return out;
}
export function editBuffer(ctx: BaseAudioContext, input: AudioBuffer, start: number, end: number, kind: Edit): AudioBuffer {
  const channels = Array.from({length:input.numberOfChannels},(_,c)=>editSamples(input.getChannelData(c),input.sampleRate,start,end,kind));
  if (!channels[0].length) throw new Error('Keep at least a little audio; use Delete recording to remove everything.');
  const out=ctx.createBuffer(channels.length,channels[0].length,input.sampleRate);
  channels.forEach((data,c)=>out.copyToChannel(data as Float32Array<ArrayBuffer>,c)); return out;
}
export function wav(buffer: AudioBuffer): Blob {
  const n=buffer.length*buffer.numberOfChannels*2; const view=new DataView(new ArrayBuffer(44+n));
  const str=(p:number,s:string)=>{for(let i=0;i<s.length;i++)view.setUint8(p+i,s.charCodeAt(i));};
  str(0,'RIFF'); view.setUint32(4,36+n,true);str(8,'WAVE');str(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,buffer.numberOfChannels,true);view.setUint32(24,buffer.sampleRate,true);view.setUint32(28,buffer.sampleRate*buffer.numberOfChannels*2,true);view.setUint16(32,buffer.numberOfChannels*2,true);view.setUint16(34,16,true);str(36,'data');view.setUint32(40,n,true);
  for(let i=0,p=44;i<buffer.length;i++)for(let c=0;c<buffer.numberOfChannels;c++,p+=2){const s=Math.max(-1,Math.min(1,buffer.getChannelData(c)[i]));view.setInt16(p,s<0?s*32768:s*32767,true);}return new Blob([view.buffer],{type:'audio/wav'});
}

export function joinAudioBuffers(ctx: BaseAudioContext, parts: AudioBuffer[]): AudioBuffer {
  if (!parts.length) throw new Error('No captured audio to combine.');
  const rate=parts[0].sampleRate;
  if(parts.some(p=>p.sampleRate!==rate))throw new Error('Audio parts must be decoded at the same sample rate.');
  const channels=Math.max(...parts.map(p=>p.numberOfChannels));
  const length=parts.reduce((sum,p)=>sum+p.length,0);
  const output=ctx.createBuffer(channels,length,rate);
  let offset=0;
  for(const part of parts){
    for(let channel=0;channel<channels;channel++)output.getChannelData(channel).set(part.getChannelData(Math.min(channel,part.numberOfChannels-1)),offset);
    offset+=part.length;
  }
  return output;
}
