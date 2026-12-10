import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VoiceRecorder, type VoiceState, type VoiceSnapshot } from './voice-recorder';

class FakeTrack {
  readyState:'live'|'ended'='live';muted=false;enabled=true;
  onmute:((event:Event)=>void)|null=null;onended:((event:Event)=>void)|null=null;
  stop(){this.readyState='ended';}
  interrupt(){this.muted=true;this.onmute?.(new Event('mute'));}
  end(){this.readyState='ended';this.onended?.(new Event('ended'));}
}
class FakeRecorder extends EventTarget {
  state:RecordingState='inactive';mimeType='audio/webm';finishes=true;
  start(){this.state='recording';}
  data(text:string){const event=new Event('dataavailable');Object.assign(event,{data:new Blob([text],{type:this.mimeType})});this.dispatchEvent(event);}
  stop(){this.state='inactive';if(this.finishes)queueMicrotask(()=>{this.data('tail');this.dispatchEvent(new Event('stop'));});}
}
function setup(options:{stallMs?:number;finalizeMs?:number}={}){
  const tracks:FakeTrack[]=[],recorders:FakeRecorder[]=[],states:VoiceState[]=[],snapshots:VoiceSnapshot[]=[],notices:string[]=[];
  let denied=false,muted=false,time=0;
  const controller=new VoiceRecorder({
    getStream:async()=>{if(denied)throw new Error('Permission denied');const track=new FakeTrack();track.muted=muted;tracks.push(track);return {getTracks:()=>[track],getAudioTracks:()=>[track]} as unknown as MediaStream;},
    createRecorder:()=>{const recorder=new FakeRecorder();recorders.push(recorder);return recorder;},
    prepareStream:async()=>{},releaseStream:()=>{},stateChanged:state=>states.push(state),snapshotChanged:snapshot=>snapshots.push(snapshot),notice:text=>notices.push(text),
    now:()=>time,stallMs:options.stallMs,finalizeMs:options.finalizeMs,watchIntervalMs:5,
  });
  return {controller,tracks,recorders,states,snapshots,notices,deny:(v:boolean)=>{denied=v;},muteNew:(v:boolean)=>{muted=v;},advance:(v:number)=>{time+=v;}};
}

test('a call closes the old part; Resume requests a fresh live microphone and preserves both sides of the call',async()=>{
  const f=setup();await f.controller.start();f.recorders[0].data('before-call');
  f.tracks[0].interrupt();await f.controller.pause();
  assert.equal(f.controller.state,'paused');assert.equal(f.tracks[0].readyState,'ended');
  await f.controller.start();assert.equal(f.tracks.length,2);assert.equal(f.recorders.length,2);assert.equal(f.controller.state,'recording');
  f.recorders[1].data('after-call');const parts=await f.controller.stop();
  assert.equal(parts.length,2);assert.equal(await parts[0].text(),'before-calltail');assert.equal(await parts[1].text(),'after-calltail');
});
test('an ended input remains a resumable session instead of silently ending the whole recording',async()=>{
  const f=setup();await f.controller.start();f.recorders[0].data('kept');f.tracks[0].end();await f.controller.pause();
  assert.equal(f.controller.sessionOpen,true);await f.controller.start();assert.equal(f.tracks.length,2);await f.controller.stop();
});
test('denied or still-muted microphone does not show Recording and does not erase the saved part',async()=>{
  const f=setup();await f.controller.start();f.recorders[0].data('original');await f.controller.pause();
  f.deny(true);await assert.rejects(f.controller.start());assert.equal(f.controller.state,'paused');assert.equal(f.controller.snapshot().segments.length,1);
  f.deny(false);f.muteNew(true);await assert.rejects(f.controller.start());assert.equal(f.controller.state,'paused');assert.equal(f.recorders.length,1);
  f.muteNew(false);await f.controller.start();f.recorders[1].data('retry');const parts=await f.controller.stop();assert.equal(parts.length,2);
});
test('manual pause/resume creates separate containers and waits for final bytes before next capture',async()=>{
  const f=setup();await f.controller.start();f.recorders[0].data('one');const pending=f.controller.pause();
  await f.controller.start();await pending;assert.equal(f.recorders.length,2);assert.equal(await f.controller.snapshot().segments[0].text(),'onetail');await f.controller.stop();
});
test('stalled recorder is paused visibly instead of showing endless recording without new bytes',async()=>{
  const f=setup({stallMs:10});await f.controller.start();f.recorders[0].data('kept');f.advance(20);
  await new Promise(resolve=>setTimeout(resolve,20));await f.controller.pause();
  assert.equal(f.controller.state,'paused');assert.ok(f.notices.some(n=>n.includes('No new microphone data')));await f.controller.stop();
});
test('missing stop event preserves available partial bytes and exposes the recovery limitation',async()=>{
  const f=setup({finalizeMs:10});await f.controller.start();f.recorders[0].finishes=false;f.recorders[0].data('partial');await f.controller.pause();
  assert.equal(await f.controller.snapshot().segments[0].text(),'partial');assert.ok(f.notices.some(n=>n.includes('may be incomplete')));await f.controller.stop();
});
test('duplicate Resume calls cannot open two microphones or create competing recorders',async()=>{
  const f=setup();await Promise.all([f.controller.start(),f.controller.start()]);assert.equal(f.tracks.length,1);assert.equal(f.recorders.length,1);await f.controller.stop();
});
