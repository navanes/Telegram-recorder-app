import {formatTime} from './selection';

interface Elements {
  root: HTMLElement;
  audio: HTMLAudioElement;
  video: HTMLVideoElement;
  play: HTMLButtonElement;
  expand: HTMLButtonElement;
  speed: HTMLButtonElement;
  seek: HTMLInputElement;
  time: HTMLElement;
  playhead?:HTMLElement;
  notice(message: string): void;
  beforePlay?():void;
  frames?: { request(callback: FrameRequestCallback): number; cancel(id: number): void };
}

// Inline controls only: no native video fullscreen / picture-in-picture action
// can take the editor out of the Telegram web view.
export function setupPlayer(elements: Elements) {
  let media: HTMLMediaElement=elements.audio;
  let selectionEnd:number|undefined;
  let disabled=false;
  let expanded=false;
  let durationHint=0;
  let voiceRate=1;
  function applyRate(){
    try{media.playbackRate=media===elements.audio?voiceRate:1;media.preservesPitch=true;}
    catch{voiceRate=1;try{media.playbackRate=1;}catch{}elements.notice('This device could not change playback speed. Normal playback is still available.');}
    elements.speed.textContent=`${voiceRate}× speed`;
    elements.speed.setAttribute('aria-label',`Playback speed ${voiceRate} times. Tap to change speed.`);
  }
  let frame:number|undefined;
  let scrubbing=false;
  const frames=elements.frames??(typeof requestAnimationFrame==='function'?{request:(callback:FrameRequestCallback)=>globalThis.requestAnimationFrame(callback),cancel:(id:number)=>globalThis.cancelAnimationFrame(id)}:undefined);
  function cancelFrame(){if(frame!==undefined){frames?.cancel(frame);frame=undefined;}}
  function animate(){frame=undefined;update();if(!media.paused&&media.getAttribute('src')&&frames)frame=frames.request(animate);}
  function startFrames(){cancelFrame();if(!media.paused&&frames)frame=frames.request(animate);}
  function knownDuration(){
    if(Number.isFinite(media.duration)&&media.duration>0)return media.duration;
    // Recorded WebM often exposes Infinity/NaN even while currentTime advances.
    // Use captured/decoded duration without seeking away to probe metadata.
    let seekableEnd=0;
    try{if(media.seekable?.length)seekableEnd=media.seekable.end(media.seekable.length-1);}catch{}
    return Math.max(durationHint,Number.isFinite(seekableEnd)?seekableEnd:0,Number.isFinite(media.currentTime)?media.currentTime:0);
  }
  function update(){
    const duration=knownDuration();
    elements.seek.max=String(duration);
    if(!scrubbing)elements.seek.value=String(Math.min(media.currentTime||0,duration));
    if(elements.playhead)elements.playhead.style.left=`${duration?Math.max(0,Math.min(100,(media.currentTime||0)/duration*100)):0}%`;
    elements.seek.disabled=disabled||!duration;
    elements.play.disabled=disabled||!media.getAttribute('src');
    elements.expand.disabled=disabled||!media.getAttribute('src');
    elements.speed.hidden=media!==elements.audio;
    elements.speed.disabled=disabled||!media.getAttribute('src');
    elements.play.textContent=media.paused?'▶ Play':'Ⅱ Pause';
    elements.time.textContent=`${formatTime(media.currentTime||0)} / ${formatTime(duration)}`;
  }
  function setExpanded(value:boolean){
    expanded=value;elements.root.classList.toggle('expanded',value);
    elements.expand.textContent=value?'Compact player':'Expand player';
    elements.expand.setAttribute('aria-expanded',String(value));
  }
  for(const target of [elements.audio,elements.video]){
    target.controls=false;
    target.addEventListener('timeupdate',()=>{
      if(target!==media)return;
      if(selectionEnd!==undefined&&media.currentTime>=selectionEnd){media.pause();selectionEnd=undefined;}
      update();
    });
    for(const event of ['loadedmetadata','durationchange','play','playing','pause','ended','emptied','seeked'])target.addEventListener(event,()=>{if(target!==media)return;update();if(media.paused)cancelFrame();else startFrames();});
    target.addEventListener('error',()=>{if(target===media)elements.notice('Playback could not load this file. The recording is retained; try downloading it.');});
  }
  async function play(){try{elements.beforePlay?.();await media.play();}catch{elements.notice('Playback could not start. Tap Play again, or download the recording.');}update();}
  elements.play.onclick=()=>{if(disabled)return;selectionEnd=undefined;if(media.paused)void play();else media.pause();};
  elements.speed.onclick=()=>{if(disabled||media!==elements.audio||!media.getAttribute('src'))return;voiceRate=voiceRate===1?1.5:voiceRate===1.5?2:1;applyRate();};
  elements.expand.onclick=()=>{if(!disabled)setExpanded(!expanded);};
  elements.seek.addEventListener('pointerdown',()=>{scrubbing=true;});
  for(const event of ['pointerup','pointercancel','blur'])elements.seek.addEventListener(event,()=>{scrubbing=false;update();});
  elements.seek.oninput=()=>{if(disabled)return;selectionEnd=undefined;try{media.currentTime=Math.max(0,Math.min(Number(elements.seek.value),knownDuration()));}catch{elements.notice('This browser cannot seek this file yet. Playback and download are still available.');}update();};
  applyRate();setExpanded(false);update();
  return {
    get media(){return media;},
    setSource(url:string,video:boolean,duration=0){
      cancelFrame();scrubbing=false;selectionEnd=undefined;durationHint=Number.isFinite(duration)&&duration>0?duration:0;
      for(const target of [elements.audio,elements.video]){target.pause();target.removeAttribute('src');target.load();}
      media=video?elements.video:elements.audio;
      elements.video.hidden=!video;
      media.src=url;media.load();applyRate();update();
    },
    playSelection(start:number,end:number){selectionEnd=end;media.currentTime=start;void play();},
    setDisabled(value:boolean){disabled=value;update();},
    setDurationHint(duration:number){durationHint=Number.isFinite(duration)&&duration>0?duration:0;update();},
    clear(){voiceRate=1;applyRate();cancelFrame();scrubbing=false;durationHint=0;selectionEnd=undefined;for(const target of [elements.audio,elements.video]){target.pause();target.removeAttribute('src');target.load();}elements.video.hidden=true;setExpanded(false);update();},
  };
}
