import {AudioQualityMonitor,type QualityWarning} from './audio-quality';
interface Options {
  enabled:HTMLInputElement;popup:HTMLElement;title:HTMLElement;message:HTMLElement;dismiss:HTMLButtonElement;
  status?:HTMLElement;level?:HTMLMeterElement;inputName?:HTMLElement;test?:HTMLButtonElement;
  storage?:Pick<Storage,'getItem'|'setItem'>;
}

export function readMicWaveform(analyser:AnalyserNode,target:Float32Array,bytes:Uint8Array):void{
  try{if(typeof analyser.getFloatTimeDomainData==='function'){analyser.getFloatTimeDomainData(target as Float32Array<ArrayBuffer>);return;}}catch{}
  if(typeof analyser.getByteTimeDomainData!=='function')throw new Error('Microphone analysis unavailable');
  analyser.getByteTimeDomainData(bytes as Uint8Array<ArrayBuffer>);
  for(let i=0;i<target.length;i++)target[i]=(bytes[i]-128)/128;
}
export function setupQualityAlerts(options:Options){
  const monitor=new AudioQualityMonitor();let recording=false,input:MediaStream|undefined,data=new Float32Array(0),bytes=new Uint8Array(0),info:MediaTrackSettings={},checkedAt=-Infinity;
  let hideTimer:ReturnType<typeof setTimeout>|undefined,lastDevice='',lastDeviceWarning=-Infinity;
  const status=(text:string)=>{if(options.status)options.status.textContent=text;};
  try{options.enabled.checked=options.storage?.getItem('note-studio.quality-warnings')!=='false';}catch{options.enabled.checked=true;}
  function hide(){clearTimeout(hideTimer);hideTimer=undefined;options.popup.hidden=true;}
  function show(warning:Pick<QualityWarning,'title'|'message'>,test=false){
    options.title.textContent=warning.title;
    options.message.textContent=warning.message+(recording?' Recording is still running.':test?' This test does not start or stop recording.':'');
    options.popup.hidden=false;clearTimeout(hideTimer);hideTimer=setTimeout(hide,12000);
    // No focus change, sound, modal alert, permission request, or recording action.
  }
  function showTest(){show({title:'Test warning popup',message:'If you can see this, the popup display works. This is a test, not a detected quality problem.'},true);}
  options.dismiss.onclick=hide;
  if(options.test)options.test.onclick=showTest;
  options.enabled.onchange=()=>{try{options.storage?.setItem('note-studio.quality-warnings',String(options.enabled.checked));}catch{}hide();monitor.reset(performance.now());status(options.enabled.checked?'Warnings enabled. Start recording to see the live microphone level.':'Warnings off. The live meter is still available while recording.');};
  hide();status('Live microphone check · ready. Bluetooth radio quality is not exposed by Telegram.');
  return {
    bindStream(stream?:MediaStream){input=stream;info={};checkedAt=-Infinity;lastDevice='';if(options.inputName)options.inputName.textContent='Input: '+(stream?.getAudioTracks()[0]?.label||'microphone name not exposed');},
    setRecording(active:boolean){
      if(active!==recording){recording=active;hide();monitor.reset(performance.now());
        status(active?'Checking microphone level… Bluetooth radio quality cannot be measured here.':'Microphone check paused. No quality verdict is available while not recording.');
        if(!active&&options.level)options.level.value=-70;
      }
    },
    sample(analyser:AnalyserNode,now:number){
      if(!recording)return;
      try{
        if(data.length!==analyser.fftSize){data=new Float32Array(analyser.fftSize);bytes=new Uint8Array(analyser.fftSize);}
        readMicWaveform(analyser,data,bytes);
        let square=0,count=0;for(const value of data){if(Number.isFinite(value)){square+=value*value;count++;}}if(!count)throw new Error('No valid diagnostic samples');
        const db=Math.max(-70,Math.min(0,20*Math.log10(Math.max(1e-7,Math.sqrt(square/count)))));
        if(options.level)options.level.value=db;
        status(`Live mic level: ${db<-50?'very quiet':db>-5?'very loud':'signal received'} · ${Math.round(db)} dBFS · ${options.enabled.checked?'warnings on':'warnings off'}. This meter does not measure Bluetooth link quality.`);
        if(now-checkedAt>1000){
          try{info=input?.getAudioTracks()[0]?.getSettings?.()??{};}catch{info={};}
          checkedAt=now;
          if(options.enabled.checked&&lastDevice&&info.deviceId&&lastDevice!==info.deviceId&&now-lastDeviceWarning>10000){
            lastDeviceWarning=now;show({title:'Microphone input changed',message:'Telegram reports a different input device. Check that your intended microphone or headset is still being used.'});
          }
          if(info.deviceId)lastDevice=info.deviceId;
        }
        if(options.enabled.checked){const warning=monitor.sample(data,now,info);if(warning)show(warning);}
      }catch{status('Live microphone analysis is unavailable in this Telegram client. Recording continues, but automatic quality warnings cannot work here.');}
    },
  };
}
