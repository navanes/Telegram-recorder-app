import {processVoiceEffect} from './voice-effect-engine';
import {isVoiceEffect} from './voice-effects';
self.onmessage=async(event:MessageEvent<{channels:Float32Array[];rate:number;effect:string}>)=>{
 try{const {channels,rate,effect}=event.data;if(!isVoiceEffect(effect))throw Error('Unknown voice effect.');const output=await processVoiceEffect(channels,rate,effect);self.postMessage({channels:output},{transfer:output.map(c=>c.buffer)});}
 catch(e){self.postMessage({error:e instanceof Error?e.message:String(e)});}
};
