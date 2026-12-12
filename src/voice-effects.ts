export const VOICE_EFFECTS={playful:'Playful / Bright',helium:'Chipmunk / Helium',deep:'Deep voice',villain:'Villain',monster:'Monster / Demon'} as const;
export type VoiceEffect=keyof typeof VOICE_EFFECTS;
export function isVoiceEffect(value:string):value is VoiceEffect{return Object.hasOwn(VOICE_EFFECTS,value);}
// Windowed granular pitch shift: fixed output length keeps existing edit times.
// Overlapping Hann grains soften joins; character presets add modest coloration.
export function voiceEffectSamples(input:Float32Array,rate:number,effect:VoiceEffect):Float32Array{
 const ratio={playful:1.25,helium:1.65,deep:.75,villain:.7,monster:.58}[effect];
 const size=Math.max(32,Math.round(rate*.06)),hop=Math.max(1,Math.floor(size/4));
 const out=new Float32Array(input.length),weights=new Float32Array(input.length);
 for(let start=-size+hop;start<input.length;start+=hop){
  for(let j=0;j<size;j++){
   const at=start+j;if(at<0||at>=input.length)continue;
   const source=start+size/2+(j-size/2)*ratio;
   // Reflect at file edges rather than adding silence or wrapping the recording.
   const period=Math.max(1,2*(input.length-1));const folded=((source%period)+period)%period;
   const position=Math.min(input.length-1,folded<input.length?folded:period-folded),a=Math.floor(position),mix=position-a;
   const sample=input[a]*(1-mix)+(input[Math.min(input.length-1,a+1)]??0)*mix;
   const weight=.5-.5*Math.cos(2*Math.PI*j/size);out[at]+=sample*weight;weights[at]+=weight;
  }
 }
 let low=0;const alpha=1-Math.exp(-2*Math.PI*1800/rate);
 for(let i=0;i<out.length;i++){
  let value=out[i]/Math.max(weights[i],1e-9);
  if(effect==='villain'||effect==='monster'){
   low+=alpha*(value-low);value=low;
   if(effect==='villain')value*=.85+.15*Math.sin(2*Math.PI*35*i/rate);
   else value=Math.tanh(value*2)*.7*(.8+.2*Math.sin(2*Math.PI*28*i/rate));
  }
  out[i]=Math.max(-1,Math.min(1,value));
 }
 return out;
}
