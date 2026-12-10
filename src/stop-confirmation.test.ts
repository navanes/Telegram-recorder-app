import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setupStopConfirmation} from './stop-confirmation';

class Element {
  hidden=false;checked=false;focused=false;disabled=false;
  onchange:(()=>void)|null=null;onclick:(()=>void)|null=null;
  focus(){this.focused=true;}
}
function fixture(saved?:string){
  const values=new Map<string,string>();if(saved!==undefined)values.set('note-studio.confirm-stop',saved);
  const enabled=new Element(),panel=new Element(),accept=new Element(),cancel=new Element(),trigger=new Element();
  let stops=0,allowed=true;
  const prompt=setupStopConfirmation({enabled:enabled as unknown as HTMLInputElement,panel:panel as unknown as HTMLElement,accept:accept as unknown as HTMLButtonElement,cancel:cancel as unknown as HTMLButtonElement,trigger:trigger as unknown as HTMLButtonElement,storage:{getItem:key=>values.get(key)??null,setItem:(key,value)=>{values.set(key,value);}},canStop:()=>allowed,stop:()=>{stops++;}});
  return {prompt,enabled,panel,accept,cancel,trigger,values,get stops(){return stops;},setAllowed:(value:boolean)=>{allowed=value;}};
}
test('manual Stop requires confirmation by default; cancel leaves the recording untouched',()=>{
  const f=fixture();assert.equal(f.enabled.checked,true);f.prompt.requestStop();assert.equal(f.panel.hidden,false);assert.equal(f.stops,0);assert.equal(f.cancel.focused,true);
  f.cancel.onclick!();assert.equal(f.panel.hidden,true);assert.equal(f.stops,0);assert.equal(f.trigger.focused,true);
  f.prompt.requestStop();f.accept.onclick!();assert.equal(f.panel.hidden,true);assert.equal(f.stops,1);f.accept.onclick!();assert.equal(f.stops,1);
});
test('turning confirmation off persists the choice and allows one-click Stop',()=>{
  const f=fixture();f.enabled.checked=false;f.enabled.onchange!();assert.equal(f.values.get('note-studio.confirm-stop'),'false');f.prompt.requestStop();assert.equal(f.stops,1);assert.equal(f.panel.hidden,true);
  const reloaded=fixture('false');assert.equal(reloaded.enabled.checked,false);reloaded.prompt.requestStop();assert.equal(reloaded.stops,1);
});
test('an automatic stop or interrupted state dismisses an open prompt without another stop request',()=>{
  const f=fixture();f.prompt.requestStop();f.setAllowed(false);f.prompt.refresh();assert.equal(f.panel.hidden,true);f.accept.onclick!();assert.equal(f.stops,0);
  f.setAllowed(true);f.prompt.requestStop();f.prompt.close();assert.equal(f.panel.hidden,true);assert.equal(f.stops,0);
});
