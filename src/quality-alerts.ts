import {AudioQualityMonitor,type QualityWarning} from './audio-quality';
interface Options {
  enabled:HTMLInputElement;popup:HTMLElement;title:HTMLElement;message:HTMLElement;dismiss:HTMLButtonElement;
  storage?:Pick<Storage,'getItem'|'setItem'>;
}
export function setupQualityAlerts(options:Options){
  const monitor=new AudioQualityMonitor();let recording=false,input:MediaStream|undefined,data=new Float32Array(0),info:MediaTrackSettings={},checkedAt=-Infinity;
  let hideTimer:ReturnType<typeof setTimeout>|undefined;
  try{options.enabled.checked=options.storage?.getItem('note-studio.quality-warnings')!=='false';}catch{options.enabled.checked=true;}
  function hide(){clearTimeout(hideTimer);hideTimer=undefined;options.popup.hidden=true;}
  function show(warning:QualityWarning){
    options.title.textContent=warning.title;options.message.textContent=warning.message+' Recording is still running.';
    options.popup.hidden=false;clearTimeout(hideTimer);hideTimer=setTimeout(hide,12000);
    // No focus change, sound, modal alert, permission request, or recording action.
  }
  options.dismiss.onclick=hide;
  options.enabled.onchange=()=>{try{options.storage?.setItem('note-studio.quality-warnings',String(options.enabled.checked));}catch{}hide();monitor.reset(performance.now());};
  hide();
  return {
    bindStream(stream?:MediaStream){input=stream;info={};checkedAt=-Infinity;},
    setRecording(active:boolean){if(active!==recording){recording=active;hide();monitor.reset(performance.now());}},
    sample(analyser:AnalyserNode,now:number){
      if(!recording||!options.enabled.checked)return;
      try{
        if(data.length!==analyser.fftSize)data=new Float32Array(analyser.fftSize);
        analyser.getFloatTimeDomainData(data as Float32Array<ArrayBuffer>);
        if(now-checkedAt>1000){info=input?.getAudioTracks()[0]?.getSettings?.()??{};checkedAt=now;}
        const warning=monitor.sample(data,now,info);if(warning)show(warning);
      }catch{/* An unavailable diagnostic must never affect recording. */}
    },
  };
}
