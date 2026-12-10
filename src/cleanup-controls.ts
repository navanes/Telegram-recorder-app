import {validRange,type TimeRange} from './selection';
export function cleanupAvailability(state:{recording:boolean;busy:boolean;audio:boolean;decoded:boolean;original:boolean}){
  const ready=!state.recording&&!state.busy&&state.audio;
  return {clean:ready&&state.decoded,compare:ready&&state.original};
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
