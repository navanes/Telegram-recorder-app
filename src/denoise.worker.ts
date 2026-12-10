import {denoiseSamples} from './denoise';
self.onmessage=(event:MessageEvent<{channels:Float32Array[];rate:number;start:number;end:number}>)=>{
  try{const {channels,rate,start,end}=event.data;const result=channels.map(channel=>denoiseSamples(channel,rate,start,end));self.postMessage({channels:result});}
  catch(error){self.postMessage({error:error instanceof Error?error.message:String(error)});}
};
