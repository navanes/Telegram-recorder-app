import {shiftSpeechPitch} from './pitch-shift';
export const LEGACY_VOICE_EFFECTS={playful:'Playful / Bright',helium:'Chipmunk / Helium',deep:'Deep voice',villain:'Villain',monster:'Monster / Demon'} as const;
export type LegacyVoiceEffect=keyof typeof LEGACY_VOICE_EFFECTS;
export function isLegacyVoiceEffect(value:string):value is LegacyVoiceEffect{return Object.hasOwn(LEGACY_VOICE_EFFECTS,value);}
// Pitch-synchronous speech processing avoids the old fixed-grain doubling.
export function legacyVoiceEffectSamples(input:Float32Array,rate:number,effect:LegacyVoiceEffect):Float32Array{
 const ratio={playful:1.25,helium:1.5,deep:.75,villain:.7,monster:.58}[effect];
 const out=shiftSpeechPitch(input,rate,ratio);
 let low=0;const alpha=1-Math.exp(-2*Math.PI*1800/rate);
 for(let i=0;i<out.length;i++){
  let value=out[i];
  if(effect==='villain'||effect==='monster'){
   low+=alpha*(value-low);value=low;
   if(effect==='villain')value*=.85+.15*Math.sin(2*Math.PI*35*i/rate);
   else value=Math.tanh(value*2)*.7*(.8+.2*Math.sin(2*Math.PI*28*i/rate));
  }
  out[i]=Math.max(-1,Math.min(1,value));
 }
 return out;
}
