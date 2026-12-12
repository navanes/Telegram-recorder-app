import {voiceEffectSamples,isVoiceEffect} from './voice-effects';
self.onmessage=(event:MessageEvent<{channels:Float32Array[];rate:number;effect:string}>)=>{
 try{const {channels,rate,effect}=event.data;if(!isVoiceEffect(effect))throw new Error('Unknown voice effect.');const output=channels.map(c=>voiceEffectSamples(c,rate,effect));self.postMessage({channels:output});}
 catch(e){self.postMessage({error:e instanceof Error?e.message:String(e)});}
};
