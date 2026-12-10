export function noiseConstraints(enabled:boolean,supported:MediaTrackSupportedConstraints):MediaTrackConstraints|true {
  // Prefer the requested setting, without making access fail on devices that
  // cannot satisfy it. Do not silently enable gain control or echo processing.
  return supported.noiseSuppression?{noiseSuppression:{ideal:enabled}}:true;
}
interface Options {
  input:HTMLInputElement;
  status:HTMLElement;
  supported:MediaTrackSupportedConstraints;
  storage?:Pick<Storage,'getItem'|'setItem'>;
}
const KEY='note-studio.noise-reduction';
export function setupNoiseReduction(options:Options){
  const supported=!!options.supported.noiseSuppression;
  try{options.input.checked=supported&&options.storage?.getItem(KEY)==='true';}catch{options.input.checked=false;}
  let report='';
  function describe(){
    options.status.textContent=!supported?'This browser does not expose noise reduction. You can still record using its normal microphone settings.':report||(options.input.checked?'Noise reduction will be requested for new audio. Existing recorded audio is unchanged.':'Noise reduction is off for new audio. Device processing may still apply.');
  }
  options.input.onchange=()=>{
    try{options.storage?.setItem(KEY,String(options.input.checked));}catch{}
    report='';describe();
  };
  describe();options.input.disabled=!supported;
  return {
    update(locked:boolean){options.input.disabled=locked||!supported;},
    audio(){report='';describe();return noiseConstraints(options.input.checked,options.supported);},
    inspect(stream:MediaStream){
      if(!supported)return;
      let actual:boolean|undefined;
      try{actual=stream.getAudioTracks()[0]?.getSettings?.().noiseSuppression;}catch{}
      if(actual===options.input.checked)report=actual?'Microphone reports noise reduction enabled. Results vary; it cannot remove every background sound.':'Microphone reports noise reduction disabled.';
      else if(actual===undefined)report=`Noise reduction ${options.input.checked?'requested':'turned off in the app'}, but this device does not report its actual setting. Listen to the preview to compare.`;
      else report=actual?'The microphone kept noise reduction enabled despite the Off preference. This device controls the final processing.':'Noise reduction was requested, but the microphone reports it disabled. Recording still works without confirmed noise reduction.';
      describe();
    },
  };
}
