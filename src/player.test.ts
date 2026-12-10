import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setupPlayer} from './player';

class Element extends EventTarget {
  textContent='';disabled=false;hidden=false;value='0';max='0';onclick:(()=>void)|null=null;oninput:(()=>void)|null=null;
  attributes=new Map<string,string>();classes=new Set<string>();
  classList={toggle:(name:string,on:boolean)=>on?this.classes.add(name):this.classes.delete(name)};
  setAttribute(k:string,v:string){this.attributes.set(k,v);}getAttribute(k:string){return this.attributes.get(k)??null;}removeAttribute(k:string){this.attributes.delete(k);}
  requestFullscreen(){throw new Error('Native fullscreen must not be used');}
}
class Media extends Element {
  controls=true;paused=true;duration=30;currentTime=0;
  set src(url:string){this.setAttribute('src',url);}
  pause(){this.paused=true;this.dispatchEvent(new Event('pause'));}
  async play(){this.paused=false;this.dispatchEvent(new Event('play'));}
  load(){this.dispatchEvent(new Event('loadedmetadata'));}
}
function fixture(){
  const root=new Element(),audio=new Media(),video=new Media(),play=new Element(),expand=new Element(),seek=new Element(),time=new Element();
  const player=setupPlayer({root:root as unknown as HTMLElement,audio:audio as unknown as HTMLAudioElement,video:video as unknown as HTMLVideoElement,play:play as unknown as HTMLButtonElement,expand:expand as unknown as HTMLButtonElement,seek:seek as unknown as HTMLInputElement,time:time as unknown as HTMLElement,notice:()=>{}});
  return {player,root,audio,video,play,expand,seek,time};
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
