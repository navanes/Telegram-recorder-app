export function cleanAudio(ctx:BaseAudioContext,input:AudioBuffer,start:number,end:number):Promise<AudioBuffer>{
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./denoise.worker.ts',import.meta.url),{type:'module'});
    const done=()=>{clearTimeout(timeout);worker.terminate();};
    const timeout=setTimeout(()=>{done();reject(new Error('Cleanup took too long. Your recording is unchanged. Try a shorter recording.'));},120000);
    worker.onerror=()=>{done();reject(new Error('Audio cleanup could not run on this device. Your recording is unchanged.'));};
    worker.onmessage=(event:MessageEvent<{channels?:Float32Array[];error?:string}>)=>{
      done();if(event.data.error){reject(new Error(event.data.error));return;}
      try{const channels=event.data.channels!;const out=ctx.createBuffer(channels.length,input.length,input.sampleRate);channels.forEach((channel,c)=>out.copyToChannel(channel as Float32Array<ArrayBuffer>,c));resolve(out);}catch(error){reject(error);}
    };
    const channels=Array.from({length:input.numberOfChannels},(_,c)=>input.getChannelData(c).slice());
    worker.postMessage({channels,rate:input.sampleRate,start,end},channels.map(channel=>channel.buffer));
  });
}
