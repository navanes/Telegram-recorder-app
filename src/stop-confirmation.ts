interface Elements {
  enabled: HTMLInputElement;
  panel: HTMLElement;
  accept: HTMLButtonElement;
  cancel: HTMLButtonElement;
  trigger: HTMLButtonElement;
  storage?: Pick<Storage,'getItem'|'setItem'>;
  canStop(): boolean;
  stop(): void;
}
const KEY='note-studio.confirm-stop';

// Only the user's Stop click uses this prompt. Safety/limit stops call the
// recorder directly and never wait for a user decision.
export function setupStopConfirmation(elements: Elements){
  try{elements.enabled.checked=elements.storage?.getItem(KEY)!=='false';}catch{elements.enabled.checked=true;}
  let pending=false;
  function close(returnFocus=false){pending=false;elements.panel.hidden=true;if(returnFocus&&elements.canStop())elements.trigger.focus();}
  elements.enabled.onchange=()=>{
    try{elements.storage?.setItem(KEY,String(elements.enabled.checked));}catch{/* Preference still applies for this visit. */}
    close();
  };
  elements.accept.onclick=()=>{if(!pending)return;const allowed=elements.canStop();close();if(allowed)elements.stop();};
  elements.cancel.onclick=()=>close(true);
  close();
  return {
    requestStop(){
      if(!elements.canStop())return;
      if(!elements.enabled.checked){elements.stop();return;}
      pending=true;elements.panel.hidden=false;elements.cancel.focus();
    },
    close,
    refresh(){if(!elements.canStop())close();},
  };
}
