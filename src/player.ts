import {formatTime} from './selection';

interface Elements {
  root: HTMLElement;
  audio: HTMLAudioElement;
  video: HTMLVideoElement;
  play: HTMLButtonElement;
  expand: HTMLButtonElement;
  seek: HTMLInputElement;
  time: HTMLElement;
  notice(message: string): void;
}

// Inline controls only: no native video fullscreen / picture-in-picture action
// can take the editor out of the Telegram web view.
export function setupPlayer(elements: Elements) {
  let media: HTMLMediaElement=elements.audio;
  let selectionEnd:number|undefined;
  let disabled=false;
  let expanded=false;
  function update(){
    const duration=Number.isFinite(media.duration)?media.duration:0;
    elements.seek.max=String(duration);
    elements.seek.value=String(Math.min(media.currentTime||0,duration));
    elements.seek.disabled=disabled||!duration;
    elements.play.disabled=disabled||!media.getAttribute('src');
    elements.expand.disabled=disabled||!media.getAttribute('src');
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
    for(const event of ['loadedmetadata','durationchange','play','pause','ended','emptied'])target.addEventListener(event,()=>{if(target===media)update();});
    target.addEventListener('error',()=>{if(target===media)elements.notice('Playback could not load this file. The recording is retained; try downloading it.');});
  }
  async function play(){try{await media.play();}catch{elements.notice('Playback could not start. Tap Play again, or download the recording.');}update();}
  elements.play.onclick=()=>{if(disabled)return;selectionEnd=undefined;if(media.paused)void play();else media.pause();};
  elements.expand.onclick=()=>{if(!disabled)setExpanded(!expanded);};
  elements.seek.oninput=()=>{if(disabled)return;selectionEnd=undefined;media.currentTime=Number(elements.seek.value);update();};
  setExpanded(false);update();
  return {
    get media(){return media;},
    setSource(url:string,video:boolean){
      selectionEnd=undefined;
      for(const target of [elements.audio,elements.video]){target.pause();target.removeAttribute('src');target.load();}
      media=video?elements.video:elements.audio;
      elements.video.hidden=!video;
      media.src=url;media.load();update();
    },
    playSelection(start:number,end:number){selectionEnd=end;media.currentTime=start;void play();},
    setDisabled(value:boolean){disabled=value;update();},
    clear(){selectionEnd=undefined;for(const target of [elements.audio,elements.video]){target.pause();target.removeAttribute('src');target.load();}elements.video.hidden=true;setExpanded(false);update();},
  };
}
