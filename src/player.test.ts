import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setupPlayer} from './player';

class Element extends EventTarget {
  textContent='';disabled=false;hidden=false;value='0';max='0';onclick:(()=>void)|null=null;oninput:(()=>void)|null=null;
  style={left:''};
  attributes=new Map<string,string>();classes=new Set<string>();
  classList={toggle:(name:string,on:boolean)=>on?this.classes.add(name):this.classes.delete(name)};
  setAttribute(k:string,v:string){this.attributes.set(k,v);}getAttribute(k:string){return this.attributes.get(k)??null;}removeAttribute(k:string){this.attributes.delete(k);}
  requestFullscreen(){throw new Error('Native fullscreen must not be used');}
}
class Media extends Element {
  controls=true;paused=true;duration=30;currentTime=0;playbackRate=1;preservesPitch=false;
  set src(url:string){this.setAttribute('src',url);}
  pause(){this.paused=true;this.dispatchEvent(new Event('pause'));}
  async play(){this.paused=false;this.dispatchEvent(new Event('play'));}
  load(){this.dispatchEvent(new Event('loadedmetadata'));}
}
function fixture(frames?:{request(callback:FrameRequestCallback):number;cancel(id:number):void}){
  const root=new Element(),audio=new Media(),video=new Media(),play=new Element(),expand=new Element(),seek=new Element(),time=new Element(),playhead=new Element(),speed=new Element();
  const player=setupPlayer({root:root as unknown as HTMLElement,audio:audio as unknown as HTMLAudioElement,video:video as unknown as HTMLVideoElement,play:play as unknown as HTMLButtonElement,expand:expand as unknown as HTMLButtonElement,seek:seek as unknown as HTMLInputElement,time:time as unknown as HTMLElement,playhead:playhead as unknown as HTMLElement,speed:speed as unknown as HTMLButtonElement,notice:()=>{},frames});
  return {player,root,audio,video,play,expand,seek,time,playhead,speed};
}
test('voice uses audio and inline expansion keeps the same player and recording mounted',()=>{
  const f=fixture();f.player.setSource('blob:test',false);
  assert.equal(f.player.media,f.audio);assert.equal(f.audio.controls,false);assert.equal(f.video.controls,false);assert.equal(f.video.hidden,true);
  f.expand.onclick!();assert.ok(f.root.classes.has('expanded'));assert.equal(f.audio.getAttribute('src'),'blob:test');assert.equal(f.expand.attributes.get('aria-expanded'),'true');
  f.expand.onclick!();assert.ok(!f.root.classes.has('expanded'));assert.equal(f.audio.getAttribute('src'),'blob:test');
});
test('expansion survives an edit source change, and video stays inline without native controls',()=>{
  const f=fixture();f.player.setSource('blob:original',true);f.expand.onclick!();f.player.setSource('blob:edited',true);
  assert.equal(f.player.media,f.video);assert.ok(f.root.classes.has('expanded'));assert.equal(f.video.hidden,false);assert.equal(f.video.controls,false);assert.equal(f.video.getAttribute('src'),'blob:edited');
});
test('play, seek and selected-range preview use the active media and stop at the selection end',async()=>{
  const f=fixture();f.player.setSource('blob:test',false);f.play.onclick!();await Promise.resolve();assert.equal(f.audio.paused,false);
  f.seek.value='12';f.seek.oninput!();assert.equal(f.audio.currentTime,12);
  f.player.playSelection(4,6);await Promise.resolve();assert.equal(f.audio.currentTime,4);f.audio.currentTime=6;f.audio.dispatchEvent(new Event('timeupdate'));assert.equal(f.audio.paused,true);
  f.player.clear();assert.equal(f.audio.getAttribute('src'),null);assert.equal(f.play.disabled,true);
});

test('video progress and seeking use the captured duration when metadata duration is Infinity or NaN',()=>{
  for(const duration of [Infinity,NaN]){
    const f=fixture();f.video.duration=duration;f.player.setSource('blob:video',true,46.08);
    assert.equal(f.seek.disabled,false);assert.equal(Number(f.seek.max),46.08);
    f.video.currentTime=15;f.video.dispatchEvent(new Event('timeupdate'));
    assert.equal(Number(f.seek.value),15);assert.equal(f.time.textContent,'00:15.00 / 00:46.08');
    f.seek.value='25';f.seek.oninput!();assert.equal(f.video.currentTime,25);
    f.player.setDurationHint(48);assert.equal(Number(f.seek.max),48);
  }
});
test('video bar advances on animation frames between sparse native timeupdate events and stops the loop on pause',async()=>{
  let next=0;const callbacks=new Map<number,FrameRequestCallback>();
  const f=fixture({request:callback=>{callbacks.set(++next,callback);return next;},cancel:id=>{callbacks.delete(id);}});
  f.video.duration=Infinity;f.player.setSource('blob:video',true,60);f.play.onclick!();await Promise.resolve();
  assert.equal(callbacks.size,1);f.video.currentTime=10.5;
  const [id,callback]=[...callbacks.entries()][0];callbacks.delete(id);callback(1000);
  assert.equal(Number(f.seek.value),10.5);assert.equal(f.time.textContent,'00:10.50 / 01:00.00');assert.equal(callbacks.size,1);
  f.video.pause();assert.equal(callbacks.size,0);
});
test('finite metadata takes precedence and pointer dragging is not overwritten by playback updates',()=>{
  const f=fixture();f.player.setSource('blob:video',true,60);f.video.duration=45;f.video.dispatchEvent(new Event('durationchange'));
  assert.equal(Number(f.seek.max),45);
  f.seek.dispatchEvent(new Event('pointerdown'));f.seek.value='20';f.video.currentTime=8;f.video.dispatchEvent(new Event('timeupdate'));
  assert.equal(f.seek.value,'20');f.seek.oninput!();assert.equal(f.video.currentTime,20);
  f.seek.dispatchEvent(new Event('pointerup'));f.player.clear();assert.equal(f.play.disabled,true);
});

test('waveform playhead follows playback and seeking rather than a separate visible bar',()=>{
 const f=fixture();f.player.setSource('blob:audio',false,30);f.audio.currentTime=15;f.audio.dispatchEvent(new Event('timeupdate'));assert.equal(f.playhead.style.left,'50%');f.seek.value='24';f.seek.oninput!();assert.equal(f.audio.currentTime,24);assert.equal(f.playhead.style.left,'80%');
});

 test('voice speed cycles through 1, 1.5 and 2 without changing position; survives edits and resets for video',()=>{
  const f=fixture();f.player.setSource('blob:voice',false);f.audio.currentTime=8;
  f.speed.onclick!();assert.equal(f.audio.playbackRate,1.5);assert.equal(f.audio.currentTime,8);assert.equal(f.audio.preservesPitch,true);
  f.speed.onclick!();assert.equal(f.audio.playbackRate,2);
  f.player.setSource('blob:edited',false);assert.equal(f.audio.playbackRate,2);
  f.player.setDisabled(true);f.speed.onclick!();assert.equal(f.audio.playbackRate,2);assert.equal(f.speed.disabled,true);
  f.player.setDisabled(false);f.player.setSource('blob:video',true);assert.equal(f.speed.hidden,true);assert.equal(f.video.playbackRate,1);
  f.player.setSource('blob:voice',false);f.speed.onclick!();assert.equal(f.audio.playbackRate,1);
  f.speed.onclick!();f.player.clear();assert.equal(f.audio.playbackRate,1);assert.equal(f.speed.disabled,true);
 });
