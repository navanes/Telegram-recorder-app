import type {VoiceEffect} from './voice-effects';
export function renderVoiceEffect(ctx:BaseAudioContext,input:AudioBuffer,effect:VoiceEffect):Promise<AudioBuffer>{
 if(typeof WebAssembly==='undefined')return Promise.reject(new Error('Voice effects need WebAssembly support. Your recording and other editing tools remain available.'));
 return new Promise((resolve,reject)=>{
  const worker=new Worker(new URL('./voice-effect.worker.ts',import.meta.url),{type:'module'});
  const done=()=>{clearTimeout(timeout);worker.terminate();};
  const timeout=setTimeout(()=>{done();reject(new Error('Voice effect took too long. Your saved recording is unchanged.'));},120000);
  worker.onerror=()=>{done();reject(new Error('Voice effect could not run. Your saved recording is unchanged.'));};
  worker.onmessage=(event:MessageEvent<{channels?:Float32Array[];error?:string}>)=>{
   done();if(event.data.error){reject(new Error(event.data.error));return;}
   try{const channels=event.data.channels!;if(!channels||channels.length!==input.numberOfChannels||channels.some(channel=>!(channel instanceof Float32Array)||channel.length!==input.length))throw Error('Voice effect returned an incomplete recording. Your saved audio is unchanged.');const out=ctx.createBuffer(channels.length,input.length,input.sampleRate);channels.forEach((data,c)=>out.copyToChannel(data as Float32Array<ArrayBuffer>,c));resolve(out);}catch(e){reject(e);}
  };
  const channels=Array.from({length:input.numberOfChannels},(_,c)=>input.getChannelData(c).slice());
  worker.postMessage({channels,rate:input.sampleRate,effect},channels.map(c=>c.buffer));
 });
}
