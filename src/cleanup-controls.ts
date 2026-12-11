import {validRange,type TimeRange} from './selection';
export function cleanupAvailability(state:{recording:boolean;busy:boolean;audio:boolean;decoded:boolean;original:boolean;edited?:boolean;applied?:boolean}){
  const ready=!state.recording&&!state.busy&&state.audio;
  return {clean:ready&&state.decoded&&!state.applied,compare:ready&&state.original&&!!state.edited};
}
export function suggestedNoiseRange(input:Float32Array,rate:number):TimeRange{
  const length=Math.min(input.length,Math.max(1024,Math.round(rate*.3)));
  if(length<Math.max(1024,rate*.15))throw new Error('Record at least 0.15 seconds of audio before cleanup.');
  let energy=0;for(let i=0;i<length;i++)energy+=input[i]*input[i];
  let best=energy,offset=0;
  for(let i=length;i<input.length;i++){energy+=input[i]*input[i]-input[i-length]*input[i-length];if(energy<best){best=energy;offset=i-length+1;}}
  return {start:offset/rate,end:(offset+length)/rate};
}
export function usableNoiseRange(range:TimeRange,duration:number,rate:number){return validRange(range,duration)&&Math.round(range.end*rate)-Math.round(range.start*rate)>=Math.max(1024,rate*.15);}

// Compare the same noise-only sample before/after. This measures attenuation,
// not speech intelligibility or a Bluetooth quality score.
export function noiseReductionDb(before:AudioBuffer,after:AudioBuffer,start:number,end:number){
 let a=0,b=0;
 for(let c=0;c<before.numberOfChannels;c++){
  const x=before.getChannelData(c),y=after.getChannelData(c);
  for(let i=Math.max(0,Math.round(start*before.sampleRate));i<Math.min(x.length,Math.round(end*before.sampleRate));i++){a+=x[i]*x[i];b+=y[i]*y[i];}
 }
 return a>1e-12?Math.max(0,Math.min(120,10*Math.log10(a/Math.max(b,1e-20)))):0;
}
