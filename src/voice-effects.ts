import {LEGACY_VOICE_EFFECTS,isLegacyVoiceEffect} from './legacy-voice-effects';
export const VOICE_EFFECTS={trickster:'Trickster',wacky:'Wacky','villain-v2':'Villain (Deep Voice)'} as const;
export type VoiceEffect=keyof typeof VOICE_EFFECTS;
export const EFFECT_SETTINGS={
 trickster:{semitones:2.4,formants:1.1,bassDb:0},
 wacky:{semitones:2,formants:1.6,bassDb:0},
 'villain-v2':{semitones:-5,formants:-2.5,bassDb:2},
} as const;
export function isVoiceEffect(value:string):value is VoiceEffect{return Object.hasOwn(VOICE_EFFECTS,value);}
export function isStoredVoiceEffect(value:string){return isVoiceEffect(value)||isLegacyVoiceEffect(value);}
export function voiceEffectLabel(value:string){return isVoiceEffect(value)?VOICE_EFFECTS[value]:isLegacyVoiceEffect(value)?`${LEGACY_VOICE_EFFECTS[value]} (previous version)`:'Voice effect';}
export function effectPitch(effect:VoiceEffect,time:number){
 const base=EFFECT_SETTINGS[effect].semitones;
 // Slow cartoon inflection plus restrained vibrato, never random jitter.
 return effect==='wacky'?base+.55*Math.sin(2*Math.PI*.8*time)+.12*Math.sin(2*Math.PI*4.8*time):base;
}
